# Agent Chat: architecture research

Research only, 2026-12-25. No app code changed. Scope: what exists, how Chat
fits beside the Live Monitor, one session and event model, persistence,
migration.

Evidence labels: **V** verified (file:line read, or command run), **I**
inferred. Paths without a prefix are under `src/`.

## 1. Recommendation in short

1. Keep two **drivers** for an agent conversation: `terminal` (today's PTY and
   TUI) and `structured` (the CLI's JSON protocol). One process is one or the
   other. Exactly one driver runs a conversation at a time.
2. Put a **session façade** in front of every send, read and status call before
   any structured session exists. Today about a dozen callers type into
   `runId`s directly, and a wrong id fails silently.
3. Ship Chat first as a **transcript view over the existing terminal
   sessions** (no new capability, Monitor untouched).
4. Then add the structured driver. To survive a window reload properly it needs
   a Chain SDK change (section 7). A raw-PTY workaround works on macOS today and
   is good enough for a flagged prototype, not for shipping.
5. Identify a conversation by agent + account + session/thread id, never by
   `runId`.
6. Move swarm, assistant, tasks and autopilot from screen parsing to events one
   consumer at a time. Terminal sessions keep the current code.

## 2. What exists today

### 2.1 Lifecycle

| Step | How it works (V) |
| --- | --- |
| Start | `openAgentTerminal` (`platform/agents.ts:274`) resolves the definition, resume flag, lint bridge, account and launch extras, then `startPty` (`:306`). Claude gets a pinned `--session-id`; Codex cannot, so `codexSessionIdsFor` (`:348`) later matches the newest rollout by UUIDv7 time. |
| Lead wiring | `swarmLead` is redeemed in `beforeStart`, just before dispatch (`platform/terminal.ts:86`), from `LEAD_WIRING` in `lib/swarm/swarm-server.ts`. Token travels in env. |
| Tag | `tags` (`agents.ts:321`): `kind`, `agentId`, `hidden`, `accountId`, `assistant`, `sessionId`; `startPty` adds `scriptName`, `projectPath`. They live in the terminal's `metadata`. |
| List | `listPtySessions` (`terminal.ts:118`) returns every running terminal. `listSessions` (`platform/scripts.ts:133`) drops hidden ones and adds ports, `waiting`, `isAgent`, Codex ids. Agent vs script in the wall is decided by matching `scriptName` to an agent **label** (`use-monitor-panels.ts:93`). |
| Monitor state | `useMonitorPanels().sync` (`:185`) rebuilds panels from `listSessions` and `localStorage["lazify-monitor-wall"]` (`monitor-session-registry.ts:3`), keyed by `runId`: order, size, title, workspace, swarm role. |
| Reload | Chain keeps the PTY and backlog. `watchAgents` (`agents.ts:233`) re-tracks tagged runs, replays backlog into the attention detector, and **kills leftover assistant sessions** (`:241`). Swarms re-adopt workers from `lazify.swarm.tracked` without a leader (`swarm-runs.ts:407`). Autopilot history, unsent-draft state, Codex id map and leader grants are lost. |
| Restart | `restartAgentSession`: `beginRestart`, read account, pick newest transcript, `stopScript`, `openAgentTerminal`, `rebindRun`, `announceReplacement`. Refused for leaders; workers restart without resume. |
| Promote to lead | Same shape in `use-monitor-panels.ts:323`, but requires the panel's own `sessionId`. |
| Stop | `stopScript` kills the PTY, then announces "session killed". `removePanel` drops the wall record and revokes leadership. On natural exit `forgetExited` emits status and removes the terminal (`terminal.ts:58`). App quit kills everything. |
| Handoff | `prepareHandoff` (`shared/lib/agents/handoff/handoff.ts`) copies the Claude transcript into the target account and resumes it, or builds a text brief pasted into a new session (`handoff/continue-session.ts`, `lib/assistant/handoff/handoff-tool.ts`). The source session keeps running. |
| Past sessions | `listAccountSessions` reads the head of each JSONL across every account (`agent-sessions.ts:269`). |

`AgentsPage` hardcodes `monitorMode = true` (`pages/AgentsPage.tsx:74`). The
older tabbed `AgentWorkspace` is still mounted hidden (`:374`), and
`docs/features/agents-views.md` says that view is retired. Chat should be a new
mode, not a revival of it.

### 2.2 Everything that depends on a PTY or screen text

A structured session produces no terminal output and accepts no keystrokes, so
each row below breaks for it unless ported.

**A. Screen parsing**

| Consumer | Reads | Structured replacement |
| --- | --- | --- |
| `attention-detector.ts` + `terminal-intent.ts` (waiting, done, busy, keep-awake, OS alerts) | byte stream; 5 s / 20 s settle timers | `turn.started`, `turn.completed`, `approval.requested` |
| `autopilot.ts` + `prompt-parser.ts` + `autopilot-policy.ts` | rolling screen tail | run `decideAutopilot` on the approval's structured command/path |
| `swarm-screen.ts` (headless xterm) and `swarm-runs.ts` (`ingest` `:289`, `currentStep`, `swarm_read`, markers `:99`, idle notice) | rendered rows | event log rendered to text; marker matched on assistant message text |
| `swarm-held.ts` (Codex "open in another app" dialog) | screen rows | not needed; map the resume error instead |
| `hooks/use-task-completion.ts` (`LAZIFY-TASK-DONE`) | rendered screen | match on assistant text |
| `lib/assistant/notices/agent-notices.ts` (quotes the question) | backlog | approval/question event |
| `lib/assistant/sessions/session-tools.ts` (`agents_overview` state by prompt regex, `agent_read`), `monitor/monitor-tools.ts` (`agents_attention` regexes), `log/assistant-log.ts` | backlog | session state + rendered log |
| `hooks/use-busy-run-ids.ts` | any output in 4 s | session state |
| `shared/terminal/terminal-pool.ts` `overflowScreens` / `readingShape` / `routineWork` (Tidy up) | xterm buffer | per-item metrics, or neutral defaults |
| `terminal/file-link-provider.ts`, `color-scheme-notify.ts`, `AgentStarting`/`useShownOutput` | xterm | links in markdown; no theme restart; `session.started` |
| `handoff.ts` `brief` | transcript files (not screen) | unchanged while persistence is on |

**B. Keystroke input** (`ptyWrite`, `pasteIntoTerminal`, bracketed paste)

- `lib/swarm/swarm-input.ts` `sendWorkerInput`: swarm start/message, lead
  notices, assistant `agent_send` / `paste` (`bridge-ports.ts`)
- `lead-notices.ts` + `platform/unsent-text.ts` (holds notices while the user
  has a half-typed line, inferred from keystrokes)
- `AssistantPill.tsx` stop (`\x1b` = interrupt); voice and the request queue
  (`use-request-queue.ts`, `use-start-assistant.ts`) end in the same send path
- `AgentsPage.tsx:167` `sendToTerminal` (pick path, rail actions)
- `send-to-agent/SendToAgentDialog.tsx`, `features/browser/components/SendToAgentButton.tsx`
- `features/tasks/components/SendTaskModal.tsx`, `TaskDetailPane.tsx`
- `features/api-studio/components/doc/DocAgentRun.tsx` (also embeds `XTermPanel`)
- `continue-session.ts` (handoff brief)
- `terminal-pool.ts` `term.onData`; `clipboard-paste.ts`
- `agents.ts` autopilot `answer` (types an option key)
- `shared/lib/agents/folder-trust.ts` flow in `use-start-assistant.ts` (Claude trust prompt)

**C. PTY registry and lifecycle**: `listSessions`, `onScriptStatus`,
`onSessionKilled`, `ptySessionTags`/`agentRunAccount`, `ptyBacklog`. Used by
monitor panels, `use-agent-terminals`, `use-live-agent-sessions`,
`SendToAgentDialog`, both task pickers, `use-preview-url`, `AgentDebugPanel`,
`SessionsPane`, swarm leader/run tracking, and `platform/environment.ts:14`
(managed root pids, so the Environment tool knows which listening processes are
Lazify's).

**D. Transcript-file features** keep working **only if the structured CLI
persists sessions**: usage and token totals (`agent-usage.ts`,
`usage/transcripts.ts`), `agent-activity-watcher.ts`, resume list, handoff,
Codex id matching. Never pass `--no-session-persistence` or an ephemeral Codex
thread. Claude/Codex usage-limit APIs are account-based and unaffected.

**Silent failure (V):** `ptyWrite` swallows errors and `ptyBacklog` returns
empty on `NOT_FOUND` (`terminal.ts:148-160`). An unported caller given a
structured session id would drop the user's text and report nothing.

**Assistant safety gap (V for the code, I for the effect):** UI snapshots omit
`.xterm, [data-agent-terminal]` (`app-control/snapshot/accessibility.ts:64`) and
clicks inside them are classed "write" (`app-control/actions/risk.ts:3`). A chat
transcript is ordinary DOM, so it would be readable. `WRITE_LABEL` (`risk.ts:4`)
has no "approve", "allow" or "accept", so the assistant could click a chat
**Allow** button as a "read" action. Chat must mark the transcript
`data-agent-terminal` (or add `data-agent-chat` to both lists) and every
approval control `data-agent-risk="write"`, or better omit approval controls
from the assistant's snapshot entirely. Screenshots skip the same omitted
subtrees (`app-control/screenshot.ts` `isRendered` uses `isOmittedSubtree`), so
a marker added to `OMITTED_SUBTREE` covers them; confirm with a test.

**Voice (V):** spoken replies arrive through the `assistant_say` MCP tool, so
they do not depend on the PTY. `AssistantPill.tsx`'s `working` is set on send
and cleared when a `say` arrives, when sending fails and on Stop (`:264`,
`:295-299`, `:332-336`), and Stop types `\x1b` into the terminal. A structured
assistant needs
`interrupt()` there and `working` driven by session events.

## 3. What the Chain SDK can do

### `terminal` (V: its `CONTRACT.md`)

Sessions are owned by Chain Core, survive reload, have `list()` with
`metadata` and `pid`, numbered output, bounded backlog (default 512 KB,
configurable), gap-free `attach`, `kill` of the process tree. It is a TTY:
stderr is merged, output is UTF-8 decoded, backlog drops whole chunks from the
front, Windows ConPTY re-renders output.

### `process-runner`

| Need | Result (V) |
| --- | --- |
| Long-lived child, streamed stdin/stdout | Yes: `keepStdinOpen`, `write`, `closeStdin`, `kill`. Already used for language servers (`platform/language-servers.ts`). |
| Exact bytes | Yes with `output: "bytes"`; text mode is exact for valid UTF-8. Line splitting is the app's job. Input is strings only, which is enough for JSON. |
| Separate stderr | Yes. |
| Survive window reload | **No.** Native keeps the handle in `ProcessRunnerState` (`chain-sdk/packages/cli/templates/lib.rs:971-976`), but `release_abandoned_work` (`:104-120`) does nothing for processes, so the child keeps running. The new page has no list, attach or kill-by-id. The SDK's `pending` map is module state (`packages/sdk/src/process-runner.ts`), so output is dropped. |
| pid, metadata, backlog, sequence numbers | None. |
| Signals other than kill | None (interrupt must be an in-protocol message). |

So after a reload a structured child is an **orphan that still holds the
conversation**. It can be waiting forever on an approval, and a naive
`--resume` creates a second writer on the same transcript.

### `storage`, `folders`, `agent-server`

SQLite with migrations; `folders.readBytes` with offset/length (incremental
transcript reads) and `watch`. Enough for persistence. No change needed.

## 4. CLI protocol probes

Claude Code 2.1.267, Codex CLI 0.180.0. All in a new folder under `$TMPDIR`,
with `--setting-sources "" --strict-mcp-config`, Haiku, under the account this
agent runs on.

**Claude (V, run):**
- One process took two user turns over `--input-format stream-json
  --output-format stream-json --include-partial-messages`.
- With `--permission-prompt-tool stdio`, a Bash call produced
  `control_request` / `can_use_tool` (tool name, input, `tool_use_id`,
  `permission_suggestions`, `blocked_path`); replying `control_response` with
  `behavior: "allow"` ran it.
- Events seen: `system/init` (once per turn, not once per process),
  `system/status`, `stream_event` (message/content block start, delta, stop),
  `assistant`, `user`, `rate_limit_event`, `result`. Stdout was JSON lines.
- Stream `uuid`, `message.id` and `tool_use_id` match the JSONL (section 5).
- `--session-id X` then `-p --resume X` in a new process kept the same id,
  the same single JSONL file, and remembered context.
- SIGTERM mid-turn (exit 143), then `--resume`, worked.

**Claude in a raw PTY (V, run, macOS):** `sh -c 'stty raw -echo; cat | claude
-p … 2>err.log'` accepted an 8 KB input line and returned 11 clean JSON lines
(no echo, CR or escapes). Without `cat |` it refused to start because stdin was
a TTY. Larger lines, approvals, Windows and Linux were not tried.

**Codex (schema only, V that the names exist):** `codex app-server
generate-json-schema` with a throwaway `CODEX_HOME`; **no thread or turn was
run**. Client methods include `thread/start|resume|fork|list|read`,
`thread/turns/list`, `thread/items/list`, `turn/start|steer|interrupt`.
Server requests include `item/commandExecution/requestApproval`,
`item/fileChange/requestApproval`, `item/tool/requestUserInput`. Notifications
include `turn/started|completed`, `item/started|completed`,
`item/agentMessage/delta`, `item/commandExecution/outputDelta`,
`turn/diff/updated`, `turn/plan/updated`, `thread/tokenUsage/updated`.
File-change decisions: `accept`, `acceptForSession`, `decline`, `cancel`.
`--help` marks `app-server` **experimental** and lists transports `stdio://`,
`unix://`, `ws://`; the TUI has `--remote`.

See `02-codex-transport.md` (same folder) for the deeper Codex study: it ran
`initialize`, read upstream source for thread locks, unload delay and resume,
and found the WebSocket listener refuses webview origins. No turn was run there
either.

**Not verified:** TUI session resumed by the structured CLI and the reverse
(I: same transcript format, so it should work); the lint `--settings` hook and
lead MCP flags under `-p`; Claude's `interrupt` control request; partial-output
recovery after a kill.

**Trust difference (V, `claude --help`):** `-p` skips the workspace trust
dialog. A structured session in an untrusted folder would load project settings
and hooks without asking. Check `folder-trust.ts` before starting one, and have
the user confirm.

## 5. Proposed model

```ts
type AgentId = "claude" | "codex";            // others stay terminal-only
type Driver = "terminal" | "structured";

interface ConversationKey {                    // durable
	agentId: string;
	accountId: string;
	sessionId: string;                         // Claude session / Codex thread
}

interface LiveAgent {                          // one live attachment
	runId: string;                             // ephemeral, changes on restart
	conversation: ConversationKey | null;      // null until the CLI names it
	driver: Driver;
	projectPath: string;
	state: "starting" | "idle" | "working" | "waiting-approval"
		| "waiting-input" | "exited" | "detached";
	title?: string;
}

type SessionEvent = { seq: number; at: number } & (
	| { type: "session.started"; sessionId: string; model?: string }
	| { type: "turn.started"; turnId: string }
	| { type: "message.delta"; itemId: string; text: string }
	| { type: "message"; itemId: string; role: "user" | "assistant"; text: string }
	| { type: "reasoning.delta"; itemId: string; text: string }
	| { type: "tool.started"; itemId: string; tool: ToolCall; parentId?: string }
	| { type: "tool.output"; itemId: string; chunk: string }
	| { type: "tool.completed"; itemId: string; ok: boolean; result?: string }
	| { type: "file.change"; itemId: string; path: string; diff: string }
	| { type: "plan"; steps: { text: string; status: string }[] }
	| { type: "approval.requested"; requestId: string; request: ToolApproval } // not swarm-approval's ApprovalRequest
	| { type: "approval.resolved"; requestId: string; decision: Decision }
	| { type: "usage"; inputTokens: number; outputTokens: number }
	| { type: "turn.completed"; turnId: string; outcome: "ok" | "error" | "interrupted"; error?: string }
	| { type: "notice"; level: "info" | "warning" | "error"; text: string }
	| { type: "unknown"; raw: string }
	| { type: "exit"; code: number | null }
);

interface ConversationPort {                   // SessionPort is taken: lib/assistant/ports.ts
	send(text: string, attachments?: Attachment[]): Promise<"sent" | "queued" | "rejected">;
	interrupt(): Promise<void>;
	respond(requestId: string, decision: Decision): Promise<void>;
	stop(): Promise<void>;
	snapshot(): { items: ChatItem[]; seq: number };
	subscribe(afterSeq: number, listener: (event: SessionEvent) => void): () => void;
}
```

Rules:
- `send` and `respond` **reject** for an unknown or exited session. No silent
  drops.
- Unrecognised protocol records become `unknown` and are kept, so a CLI update
  degrades visibly.
- `turn.completed` replaces idle detection. It is **not** task completion: the
  swarm's `LAZIFY-SWARM-DONE` and task markers stay, matched on assistant text.
- Approvals have one answer. Monitor, Chat and autopilot race through the same
  `respond`, and the first wins.

### Adapters

An adapter is pure: `decode(line) -> SessionEvent[]`, `encode(command) ->
line`, plus `launch(spec) -> argv`. It never touches `@chain/sdk`, so recorded
fixtures test it.

| Model | Claude | Codex (I until run) |
| --- | --- | --- |
| Start / resume | `--session-id` / `--resume` argv | `initialize`, `thread/start` / `thread/resume` |
| Send | `{"type":"user",…}` | `turn/start` (`turn/steer` while working) |
| Delta | `stream_event.content_block_delta` | `item/agentMessage/delta` |
| Tool | `assistant` `tool_use`, `user` `tool_result` | `item/started`, `item/completed`, `outputDelta` |
| Diff | derive from Edit/Write input | `turn/diff/updated`, fileChange items |
| Approval | `control_request can_use_tool` / `control_response` | `item/*/requestApproval` JSON-RPC reply |
| Interrupt | `control_request interrupt` (unverified) | `turn/interrupt` |
| Turn end | `result` | `turn/completed` |

`--permission-prompt-tool stdio` and the `control_*` messages are the Agent
SDK's wire protocol, not a documented CLI contract. Pin a minimum CLI version,
probe it, and fall back to the terminal driver.

### Launch

`features/agents/AGENTS.md` says account env is built only in
`openAgentTerminal`. Extract a `prepareAgentLaunch(...)` in `platform/` that
returns `{ command, args, env, tags }` (account, lint, extras, lead wiring,
resume), and have both drivers call it. Terminal Codex sessions must keep
`--no-daemon` from the first launch (`docs/features/codex-lead-probe.md`).
`app-server` rejects that flag and is its own server (run in
`02-codex-transport.md`), but it holds a per-thread writer lock, so the
one-writer rule still applies. `-c` works on `app-server` although `--help`
words it as deprecated; per-thread settings can also go in `thread/start`
`config`.

Terminal-only forever: sign-in (a new account signs in inside the TUI), custom
agents, Gemini, Copilot, Cursor, and scripts.

### Where state lives

| State | Home |
| --- | --- |
| Process, stream buffer | Chain (survives reload) |
| Live session registry, parsed events | one module store in `platform/agent-chat/`, not React state |
| Conversation history | the CLI's transcript / Codex thread API (**source of truth**) |
| Index: title, pinned, archived, last driver, last read | SQLite |
| Wall layout | `lazify-monitor-wall`, unchanged, still by `runId` |
| Composer drafts | per conversation key, in the index |
| Mode (Monitor/Chat) | app setting |

### Persistence and long histories

- Do not copy transcripts into SQLite. Add migration **version 7** to
  `APP_MIGRATIONS` in `platform/database.ts`. Version 6 is taken (`:18`), so
  appending to `MIGRATIONS` would collide.

```sql
CREATE TABLE agent_conversations (
  agent_id TEXT NOT NULL, account_id TEXT NOT NULL, session_id TEXT NOT NULL,
  project_path TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0,
  draft TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL,
  PRIMARY KEY (agent_id, account_id, session_id)
);
```

- Read JSONL backwards in byte slices (`readFileSlice`): newest turns first,
  older on scroll. `usage/transcripts.ts` `readLines` already handles partial
  appends. Codex can use `thread/turns/list` when its server is up.
- Virtualise the message list; collapse tool output; cap any one item (for
  example 64 KB) with "show all" reading from the file; batch deltas per animation
  frame; keep only visible sessions' full items in memory.
- Transcript formats are private to each CLI. Parse tolerantly, pin fixtures.
- Show subagent/sidechain records nested under their parent tool call.
- "Delete conversation" should only archive in Lazify. Do not delete CLI files.

### Merging history with live events

Order: (1) read the transcript tail, (2) replay the transport buffer from its
oldest retained point, (3) attach live. Dedupe by stable id, never by text or
position.

- **Claude (V, one run):** the stream's `uuid`, `message.id` and `tool_use_id`
  all match the JSONL records, and a client-supplied user-message `uuid` is kept
  on disk. Key messages by `message.id` (one message spans several records and
  deltas), tools by `tool_use_id`, user messages by the `uuid` Lazify sends.
- **Codex (I, schema):** `item.id`, `turn.id` and `clientUserMessageId` (see
  `02-codex-transport.md`). Not compared with rollout records.
- Deltas for an item already complete in the transcript are discarded. A buffer
  that starts mid-line drops that first line.
- **An unanswered approval or question exists only in the live protocol.** If
  the buffer no longer holds it, show "This turn is waiting on a request that
  was lost", offer interrupt then resume, and never guess an answer. A request
  already answered before a reload is recognised from its `tool_result`, so
  persist answered request ids with the session record.

### Conversation identity for terminal sessions

`ConversationKey` is exact for structured sessions. For terminal sessions it is
weaker:

- **Claude:** the tag holds the launch `--session-id`
  (`docs/chain-sdk-requests/33-know-which-conversation-an-agent-run-holds.md`
  records that launch and `--resume` keep it). Whether `/clear` or an in-TUI
  `/resume` moves the run to another id is **unverified**; if it does, the tag
  is stale.
- **Codex:** request 33 is open. `codexSessionIdsFor` (`agents.ts:348`) guesses
  by start time against the UUIDv7 time, so two sessions started close together
  can be swapped, and the guess is lost on reload until recomputed.
- **Sessions from before the tag, or started outside Lazify:** no id.

So Chat over a terminal session must show a **bound** state. Exact id: show the
transcript. Unknown or guessed with more than one candidate: show "Lazify can't
tell which conversation this is", with the terminal and a manual pick. A tagged
transcript that stops changing while the terminal is working, or a newer file
for the same project and account: flag it as possibly stale and offer the pick.
The composer stays on the terminal, so a wrong transcript never changes where
text goes, but it can mislead the user about what they are answering.

### Monitor and Chat sharing a session

| | Monitor shows | Chat shows |
| --- | --- | --- |
| `terminal` driver | xterm, as today | transcript view (file tail), composer types through the façade, approvals say "Answer in terminal" with the terminal one click away |
| `structured` driver | a compact session panel (status, last messages, approve/deny) in the same wall slot | full conversation |

- Both are views on one `runId`; neither owns the process.
- **Terminal-driver send rule.** `deliver()` (`swarm-input.ts:28-68`) only
  checks for Codex's held dialog, then pastes and sends Return. With a
  permission menu on screen that Return may pick the highlighted option (I),
  and a half-typed TUI draft gets the chat text appended (I). So `send` must
  queue or reject while `isWaiting(runId)` or `hasUnsentText(runId)` is true,
  re-check immediately before the Return, and say why in the composer. Both
  signals are heuristics (screen text and keystroke shape), so this narrows the
  risk without removing it.
- For Codex, chat to terminal is `thread/unsubscribe` with
  `thread_unload_delay_secs: 0` so the lock is released at once (source reading
  in `02-codex-transport.md`, not run).
- **Switching driver** = wait for idle, stop, resume with the other driver, then
  `announceReplacement(old, new)` so wall position, size, title and tabs follow,
  as restart does today. Stop first is mandatory: Codex shows "open in another
  app" and a typed `f` forks (`codex-lead-probe.md`); two Claude processes on
  one transcript are untested and should be assumed unsafe.
- Never offer switching for a swarm leader or worker (same rule as restart).
- In the terminal-driver Chat, file records arrive in whole messages, so there
  is no token streaming, and the TUI's on-screen permission prompts are not in
  the transcript (I). The attention detector still supplies "waiting".

## 6. Alternatives rejected

| Option | Why not |
| --- | --- |
| Parse the TUI screen into chat bubbles | Repaints, wrapped rows, no tool structure. `swarm-screen.ts` already shows how much heuristics that takes. |
| One `claude -p` process per turn (Mneme's pattern in the process-runner contract) | No mid-turn input, startup cost each turn, and approvals still need a live pipe. Still orphans on reload. |
| Structured CLI inside `terminal` as the shipped transport | Works on macOS with no SDK change, but relies on behaviour the contract does not promise: merged stderr, decoded output, backlog that can cut the first JSON line, `sh`/`stty`/`cat` (no Windows), no EOF. Keep for the prototype. |
| `processRunner` as is | Orphans on reload. |
| Node broker (`node/`) using the vendor SDKs | Another process and a user-Node dependency; it needs the same survive-reload and reconnect support, or a detached `launch()` with its own localhost server and auth. |
| `codex app-server --listen ws://` with TUI `--remote` | The only true "two live views on one thread", but Codex only and experimental; the server answers 403 to any request with an `Origin` header, which a webview always sends (run in `02-codex-transport.md`). Revisit later. |
| Claude `--remote-control` | Interactive TUI mirrored to the vendor's service, not a local protocol. |
| Lazify-owned transcript database | Duplicates CLI files, drifts, and copies sensitive content. |

## 7. Capability need (to file as a request, not written here)

Suggested title: **"Long-running piped programs that outlive a page reload"**.
The app needs, for a program driven over stdin/stdout:

1. It keeps running across reload and navigation, and is killed at app quit
   (including, ideally, not being orphaned when `chain dev` restarts).
2. List running and exited programs with app-supplied label and metadata, pid,
   start time.
3. Reattach with no gap or duplicate from a known point, so an approval request
   emitted while no page was listening is still delivered.
4. stdout and stderr kept separate, stdout byte-exact; a bounded buffer that
   trims on line boundaries **and reports that it trimmed**, with a size the app
   sets. Need 3 can only be met inside that buffer: an approval request older
   than it is lost, and the app then has to interrupt and resume. The app also
   needs the loss to be detectable, never silent.
5. `write`, `closeStdin`, `kill` (tree) by id from a new page.
6. Learn of an exit that happened while detached, with the exit code.
7. `cwd` grant checks, `env`, login-shell `PATH`, as `run()` has now.
8. Windows and Linux behaviour stated.

## 8. Migration

Each phase ships alone and leaves the Monitor working. Every phase: `npm run
typecheck` and `CI=true npx vitest run tests/features/agents tests/platform`.

**Phase 1: façade, no behaviour change**
- Add `platform/agent-launch.ts` (launch spec), `platform/agent-session.ts`
  (`ConversationPort` over PTY).
- Change `platform/agents.ts`, `lib/assistant/bridge-ports.ts`, `ports.ts`,
  `SwarmBridge.tsx`, `SendToAgentDialog.tsx`, browser/tasks/API Studio send
  callers to go through it.
- Exit: existing tests pass unchanged; an unknown id rejects; launch argv/env
  identical in `tests/platform/agents.test.ts`.

**Phase 2: Chat over terminal sessions**
- Add `features/agent-chat/` (`pages/ChatPage.tsx`, `components/`
  conversation list, message list, tool call, diff, composer; `hooks/`),
  `platform/agent-transcripts.ts`, `shared/lib/agents/transcript/{claude,codex}.ts`,
  migration 7, a mode switch in `AgentsPage.tsx`, i18n keys (en, cn, kh),
  `docs/features/agent-chat-mode.md`.
- Mount `SwarmBridge` and panel state as today; Chat reads `useMonitorPanels`.
- Add the assistant-safety markers from 2.2.
- Exit: send is held while a permission prompt is showing or the terminal has
  unsent text; an unknown or ambiguous session id shows the pick state, not a
  guessed transcript; per-project list shows live and past conversations across
  accounts;
  opening one does not restart it; long transcript (10 MB) opens on its newest
  turns; switching modes keeps every terminal and its scrollback; assistant
  snapshot contains no transcript text.

**Phase 3: structured driver, behind a flag**
- Add `shared/lib/agents/protocol/{events,claude-adapter,codex-adapter}.ts`,
  `platform/agent-chat/{transport,structured-session}.ts`. `transport` is one
  small interface (write line, lines from seq, kill, list) with the raw-PTY
  implementation first and the new capability later.
- **Keep structured runs listed.** Carry `driver` through `PtySessionInfo`
  (or the façade's registry) → `listSessions` → `PtySession` → `MonitorPanel`,
  and branch only where code renders, parses or types. Filtering them out would
  make `sync()` prune their wall order, size, title and workspace
  (`use-monitor-panels.ts:185-240`), let `reconcileLeaders` revoke a lead, and
  drop their pid from `managedRootPids`. Every consumer in 2.2 A and B needs the
  branch, or it reads JSON as screen text or types into the protocol.
- A Codex chat session is a **thread on a shared per-account `app-server`**
  (`02-codex-transport.md`), not a process. So `runId` must be issued by the
  façade, `listSessions` merges terminal sessions with a persisted structured
  registry, "stop" is `thread/unsubscribe` rather than kill, and port/pid
  attribution is per server, not per session. A lead may need its own server so
  its token stays separate.
- `use-monitor-panels.ts`, `AgentMonitorSlot/Panel`: render by driver. Claude
  first; Codex after a real probe of turns, approvals and resume.
- Exit: recorded-fixture adapter tests; reload mid-turn and mid-approval
  reattaches with no lost or duplicated item; approve and deny both work;
  interrupt works; terminal to structured and back keeps the session id; usage
  and resume list include the session.

**Phase 4: move consumers to events**, one at a time, terminal path kept:
attention/keep-awake/alerts, then assistant tools and notices, then tasks
completion, then swarm runs (`output` built from events, so `swarm_read` keeps
its cursor), then autopilot (only after the policy is re-tested on structured
input). Exit per consumer: its existing tests plus a structured-session twin.
Tag panels by `agentId` instead of matching labels.

**Phase 5:** make structured the default for new Claude/Codex sessions if the
user wants it; terminal remains a per-session choice.

## 9. Existing defects noticed (not fixed)

1. `restartAgentSession` passes `accountId` to `listAgentSessions`
   (`restart-agent-session.ts:47`), but the implementation takes only
   `(projectPath, limit)` (`agent-sessions.ts:283`, wired directly at
   `platform/lazify.ts:86`). The newest transcript of **any** account can be
   resumed under the replaced session's account. `features/agents/AGENTS.md`
   says the filter exists. (`promote` passes it too but then matches on
   `sessionId`.)
2. Restart picks the newest transcript (`restart-agent-session.ts:49-52`), not
   the panel's own `sessionId`; with two sessions in a project it can resume the
   other one.
3. `handoff.ts:99` flattens the project path with `/[/.]/g`, while
   `agent-sessions.ts:114` uses `/[^a-zA-Z0-9]/g`. Paths with spaces or
   underscores likely fail handoff with "transcript unavailable".
4. `accountOfSession` (`agents.ts:267`) searches only the newest 15 sessions, so
   resuming an older one can fall back to the active account.

Fix 1 and 2 before Chat: Chat's resume and driver switch depend on picking the
exact conversation.

## 10. Risks

- Vendor protocols change: Claude's control messages are undocumented, Codex
  app-server is experimental.
- Two writers on one conversation (orphan after reload, or TUI left running).
- Chat shows the wrong or a stale transcript for a terminal session, or its
  Return answers a permission prompt (section 5).
- A shared Codex server is a shared failure: one crash drops all its chats.
- A structured session skips the trust dialog.
- Assistant reading transcripts or approving tools.
- Billing and terms: whether `-p` usage on a subscription login is counted or
  allowed the same as the TUI was not checked. Confirm before Phase 3.
- TUI features (slash commands, pickers, `/login`) are not all available in
  structured mode; users need the switch back.
- Parity: Electron Lazify has no Chat, so this has no golden fixture and should
  be recorded in `docs/rewrite/06-parity-matrix.md` as new.
- Large uncommitted work in the tree touches many files listed here; phase 1
  should start after it is committed.

## 11. Open questions for the user

1. Is a transcript-only Chat (phase 2, no token streaming, approvals in the
   terminal) worth shipping on its own?
2. Wait for the SDK capability, or ship structured mode on macOS over the raw
   PTY first?
3. Which platforms must Chat support?
4. New sessions started from Chat: structured by default?
5. Should the Monitor's structured panel allow approving, or only link to Chat?
6. Should autopilot apply to structured sessions at first?
7. Should past conversations from plain terminals (outside Lazify) appear? They
   do in today's resume list.

## Probe record

Folder: `$TMPDIR/arch-probe.8Vu1Qc` (scripts in `driver/`). Claude, Haiku:
- one two-turn run with persistence off;
- four resume runs (one killed mid-turn);
- raw-PTY attempts while fixing the script and stdin, of which **two** got a
  model reply (the first only failed to detect `result`), persistence off;
- one persisted run comparing stream ids with the JSONL.

The persisted runs saved two session files for temporary folders under the
current account. Codex: schema generation and help only. No sign-in or sign-out,
no existing session touched, no credential read, no Codex thread started.
