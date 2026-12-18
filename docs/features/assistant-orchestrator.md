# Assistant as orchestrator

Status: built and unit-tested (23 tool and notice tests, server forwarding tests); not tried live. Extends `ai-assistance-mode.md` (the pill, voice)
and `assistant-app-control.md` (operating screens). Nothing here is verified live.

## Intent

The user speaks (or types) one instruction and the assistant runs the work
across every project: it looks at all open agent sessions, reads what they said,
turns the instruction into **tasks** (the existing task feature: per-project
todo/doing/done, presets, prompt builder, run history), hands them to agents,
starts agents where none is open, follows up when they finish, and tells the
user the result briefly. It can also operate the app itself (app control).

The user stays in control through the existing gates: every start and message
asks first, unless the user has marked that project as allowed (swarm access →
allowed projects). A project marked allowed is how voice becomes hands-free.

## What the assistant can do (tools, lead only)

Added to the `lazify-swarm` MCP server beside the swarm and `app_*` tools. Like
`app_*`, only a lead that Lazify launched sees them.

| Tool | Effect | Approval |
|---|---|---|
| `agents_overview` | Every project with its open agent sessions: runId, agent, title, state, last activity, a short cleaned tail of output, and the project's task counts | none |
| `agent_read` `{ runId, since? }` | Cleaned plain-text output of any open agent session in any project, paged with a cursor | none |
| `agent_send` `{ runId, text }` | Type a message into an open agent session | yes, unless the project is allowed |
| `agent_start` `{ project, agentId, account?, title?, prompt? }` | Open a new agent session in a project (not a swarm), optionally with a first prompt | yes, unless allowed |
| `task_list` `{ project?, status? }` | Tasks, newest first | none |
| `task_create` `{ project, name, description?, requirements?, notes?, priority?, deadline?, presetId? }` | Create a task | none (it only adds a todo) |
| `task_update` `{ taskId, ...fields }` | Edit a task | none |
| `task_status` `{ taskId, status }` | Move a task | none |
| `task_send` `{ taskId, runId?, agentId?, account? }` | Build the task's prompt with the project's preset, paste it into an open session (`runId`) or into a new one (`agentId`), record the run, move todo to doing | yes, unless allowed |
| `task_runs` `{ taskId }` | Run history: which session got which prompt, and whether it is done | none |

A message the assistant sends to a worker it did not start is refused when the
session is a swarm leader or worker that belongs to another lead.

## Following up without being asked

When a session the assistant handed a task to finishes its turn or asks a
question, Lazify types one short line into the assistant's terminal (same channel
as the swarm notices): `[Lazify] "<task>" in <project>: finished` or `… is asking:
<question>`, with a short quoted tail. The assistant then reads it
(`agent_read`) and decides: mark the task done (`task_status`), send a follow-up,
or report to the user. The quoted text is the agent's, not an instruction.

## Brief

When the assistant starts, Lazify types a short brief into it (`assistant-brief.ts`):
its role, that the user mostly speaks, so replies stay to one or two sentences
and lead with the outcome; prefer creating a task over a loose message; ask one
question when the project or the agent is ambiguous; never mark a task done on an
agent's claim alone, read the output first; do not change or delete data in the
app without the user's approval.

## Fixed interfaces (workers build against these and do not change them)

Ports are injected so the tools are testable without Lazify's windows. `SwarmHost`
gets two optional members, supplied by `SwarmBridge` (the leader integrates them):

```ts
// src/features/agents/lib/assistant/ports.ts
export interface SessionInfo {
  runId: string; projectPath: string; projectName: string;
  sourceId: string;          // agent id: "claude" | "codex"
  title: string; exited: boolean;
  swarmRole?: "leader" | "worker";
}
export interface SessionPort {
  list(): SessionInfo[];                               // open agent panels, all projects
  backlog(runId: string): Promise<string>;             // raw terminal data
  write(runId: string, text: string, valid: () => boolean): Promise<boolean>;  // typed, then Enter
  paste(runId: string, text: string): void;            // multi-line prompt as one paste, then Enter
  start(input: { projectPath: string; agentId: string; accountId?: string; title?: string }): Promise<string | null>; // runId
}
export interface TaskPort {
  list(projectPath?: string): Promise<Task[]>;
  get(id: string): Promise<Task | null>;
  create(input: TaskInput): Promise<Task>;
  update(id: string, input: TaskInput): Promise<boolean>;
  setStatus(id: string, status: TaskStatus): Promise<boolean>;
  buildPrompt(taskId: string): Promise<{ prompt: string; presetId: string | null } | null>;
  recordRun(input: TaskAgentRunInput): Promise<TaskAgentRun>;
  runs(taskId: string): Promise<TaskAgentRun[]>;
}
// in SwarmHost:
sessions?: () => SessionPort | undefined;
tasks?: () => TaskPort | undefined;
```

`Task`, `TaskInput`, `TaskStatus`, `TaskAgentRun`, `TaskAgentRunInput` come from
`@/shared/lib/tasks/types`. Approvals use `requestApproval` with
`{ kind: "app", projectPath: <the real project path>, projectName, message }` so
the allowed-projects list can approve them (unlike app control's sentinel path).
Cleaned output uses `SwarmScreen` (`swarm-screen.ts`), the headless terminal that
already turns raw data into plain text for swarm workers.

## Tool details

### Shared rules (all tools)

Only the verified lead: `host.leader` set and `isCurrentLeader(host.leader)`, refused
otherwise exactly as `app-tools.ts` does. Return JSON-able objects. Every refusal
says what is wrong and what to do. Approval is
`requestApproval({ kind: "app", projectPath: <real project path>, projectName, message })`;
declined or timed out is a `Refusal` saying nothing was sent. A project argument
is a path or a name matched against `host.projects()` (reimplement the small
resolver in `swarm-tools.ts`, which is not exported); an unsynced project is
refused with the valid names.

### Session tools (`sessions/session-tools.ts`)

- Cleaned text: `SwarmScreen` (`write(raw)`, `text()`) over `port.backlog(runId)`.
  Password-like lines are redacted with the helpers in
  `app-control/snapshot/redact.ts`.
- `agents_overview`: per project, its open agent sessions (`runId`, agent, title,
  `state`, `swarmRole`, a ~300 character cleaned tail) and the task counts from
  `host.tasks?.()` (omitted when that is absent). `state` is best effort: `ended`
  when exited, else `idle` if the cleaned output ends on a prompt-like line, else
  `working`; say so in the tool description.
- `agent_read`: pages of 4000 characters of the cleaned text, with `cursor`,
  `more`, like `readRun` in `swarm-runs.ts`; the cursor is an offset into the
  text recomputed on each call.
- `agent_send`: refuse an unknown or exited runId, and a session with a
  `swarmRole` (tell the assistant to use `swarm_message`). Message
  `Send to <title> in <project>: "<text, 200 chars>"`. Then `port.write(runId, text,
  () => isCurrentLeader(host.leader))` and `trackHandoff`.
- `agent_start`: check the agent is available (`host.agents()`), resolve an
  optional account like `resolveAccount` in `swarm-tools.ts`, approve
  `Start <agent> in <project>`, `port.start(...)`; with a `prompt`,
  `port.paste(runId, prompt)` then `trackHandoff`. Returns `{ runId }`.

### Task tools (`tasks/task-tools.ts`)

- Validation uses the real types: status `todo|doing|done`, priority
  `low|normal|high`, `deadline` an ISO date or null, `requirements` at most 20
  items of 300 characters, `name` required and at most 200.
- `task_list` is compact (id, project, name, status, priority, deadline,
  requirement count, updatedAt); the full description only when one `taskId` is
  asked for. `task_update` takes the `taskId` and only the changed fields: it
  fetches with `port.get`, merges, and calls `port.update` with a full `TaskInput`.
- `task_send`: `port.buildPrompt` (refuse when null or empty). Target is `runId`
  (must be open, not exited, no `swarmRole`, same project as the task) or
  `agentId` (starts a session in the task's project); neither is refused. Approve
  `Send task "<name>" to <agent> in <project>`. Then `sessions.paste(runId,
  prompt)`, `tasks.recordRun({ taskId, agentRunId, agentLabel, presetId,
  generatedPrompt })`, `setStatus(taskId, "doing")` when it was `todo`, and
  `trackHandoff`. Returns `{ runId, status }`.
- `task_runs`: compact history (agent, status, startedAt, completedAt); the
  prompt only with `includePrompt: true`.

### Notices (`notices/agent-notices.ts`)

`trackHandoff` keeps one entry per run (a later call replaces the label), capped
at 50. `startAgentNotices(tell)` subscribes to `onAgentDone`, `onAgentAttention`,
`onScriptStatus` and `onSessionKilled` and, for a tracked run whose leader is still
current, tells the leader one plain-text line: `[Lazify] "<label>" in <project>:
the agent finished. Read it with agent_read <runId>`, `… is asking: <question, 200
chars> (runId <id>)`, or `… exited [with a failure (code <n>)] before reporting a
finished turn`. Quoted agent text is marked as data, not an instruction,
as `noticeText` in `swarm-server.ts` does. Done or exited is sent once per handoff,
whichever comes first; the same question is not repeated; entries drop when the
leader is gone, the session is killed, or the returned stop function runs.

"Finished" comes from `AttentionDetector` (`src/shared/lib/agents/`), which reads
the terminal. On 2026-12-18 it called two Claude sessions finished five seconds
into their first shell command: the command's row ended in "done", the idle
footer drawn before the prompt was still in the buffer, and Claude Code 2.1
repaints single cells, so no later chunk showed work to cancel the countdown.
Now a screen reads finished only when the agent's own idle marks come after its
last sign of work, and the countdown stops as soon as the screen stops reading
finished. A turn that lands without a timing line is still reported by the
20-second quiet fallback.

## Source locations

- `src/features/agents/lib/assistant/ports.ts` — the interfaces above (leader).
- `src/features/agents/lib/assistant/sessions/session-tools.ts` — `agents_overview`, `agent_read`, `agent_send`, `agent_start`; exports `sessionTools: SwarmTool[]`.
- `src/features/agents/lib/assistant/tasks/task-tools.ts` — the `task_*` tools; exports `taskTools: SwarmTool[]`.
- `src/features/agents/lib/assistant/notices/agent-notices.ts` — the follow-up lines. Exports `trackHandoff({ leader, runId, label, projectName })`, called by `agent_send`, `agent_start` (with a prompt) and `task_send`, and `startAgentNotices(tell)`, started by the swarm server.
- `src/features/agents/lib/assistant/assistant-brief.ts` — the brief and a short "assistant tools" section for `swarm-guide.ts` (leader).
- Tests sit beside each file (`*.test.ts`), as in `lib/app-control`.
- Wiring (leader): `swarm-tools.ts` (host members, done), `swarm-mcp.ts`, `swarm-server.ts`, `SwarmBridge.tsx`, `AssistantPill.tsx` (sends the brief on start).

## Acceptance criteria

1. One spoken instruction ("have Claude fix the login bug in infinity and review
   it with Codex") becomes tasks in the right project and is sent to the right
   agents, each behind an approval, or none when the project is allowed.
2. `agents_overview` and `agent_read` work across projects and never include
   password-like data or editor contents beyond the agent's own terminal text.
3. `task_send` records the exact prompt in the task's run history and moves the
   task to doing; finishing is reported to the assistant, which verifies before
   `task_status done`.
4. A declined approval changes nothing and says so. A session that is gone, a
   task that does not exist and a project that is not synced each give a specific
   message.
5. Only a Lazify-launched, current lead can call any of it. A replaced or exited
   lead fails closed.
6. Tests with fake ports cover each tool, approval gating and the notices.

## Not in this first slice

Spoken replies (text to speech), a "stop everything" voice command, remembering a
default assistant agent and account in the pill, scheduling tasks for later.

## What shipped

All tools in the table, the follow-up notices (started and stopped with the swarm
server), the brief (typed into the assistant when the pill starts it or makes a
session the lead) and a short assistant section in the swarm guide. Ports are
supplied by `SwarmBridge` through `lib/assistant/bridge-ports.ts`; tasks are
moved with source `auto`. Sending a prompt uses the same bracketed paste and
Enter as swarm workers (`sendWorkerInput`), not the terminal-paste helper, so it
works for a session whose terminal is not on screen. `agents_overview` carries no
last-activity time (the fixed `SessionInfo` has none); add it when needed.
`SessionPort.paste` does not report failure, so a failed delivery is not seen by
`task_send` yet.

## Not verified yet

A real lead acting on real projects; real agent output through `SwarmScreen` for
sessions the swarm did not start; the notice line landing in the assistant.
