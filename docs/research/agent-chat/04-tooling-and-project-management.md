# Agent chat: tooling and project management (functional requirements)

Research only, 2026-12-25. No app code changed. Behaviour, not visuals.
Paths are relative to `lazify-chain/` unless they start with `chain-sdk/`,
`mneme/` or `chronos/`. **Verified** means a file was read or a command run.
**Inferred** means concluded from that. Section 9 says which is which.

## 1. Summary

**Recommendation.** Chat mode is a second view over the same conversations,
not a second product. Build it on one new object, a durable **conversation**
record, and ship in two steps: **R1a** over today's terminal sessions, then
**R1b** with a structured driver. Together they do five things well:

1. List, start, resume, rename, archive and find conversations per project.
2. Send, queue and stop; choose model, effort and permission mode.
3. Answer approvals and questions, with one "needs you" list across projects.
4. Show what each turn changed, and reuse the existing Changes and Git panels.
5. Never lose track of a running agent: failures, limits, sign-out, reload.

Left for later: steer, fork, rewind, worktrees, in-chat swarm control,
per-turn revert, full-text search.

Three findings shape the plan more than any feature:

- **Much of Lazify hangs off the terminal stream.** Attention, done alerts,
  keep-awake, format-after-turn, task completion, swarm completion and the
  assistant all read PTY output or write PTY input. A chat conversation
  driven any other way silently loses all of them unless each is re-driven
  (section 3.2).
- **A piped agent process can't be reattached after a page reload.** Terminal
  sessions can. If Chat uses `desktop.processRunner`, a reload leaves an
  agent running, unseen, possibly editing files (section 7, gap G1).
- **Today nothing durable identifies a conversation.** Titles, order and
  grouping are keyed by `runId` in `localStorage` and pruned when the run
  goes (`src/features/agents/hooks/monitor-session-registry.ts:130-170`).

## Ranking at a glance

**R1a** is the first usable release, a chat view over today's terminal
sessions. **R1b** adds the structured driver and everything that needs one.
**L** later, **N** not worth it. "Needs" is what carries the feature: today's
*terminal* run, or a *structured* protocol.

| ID | Requirement | Rank | Needs | Why |
| --- | --- | --- | --- | --- |
| PC-1 | Conversation record | R1a | terminal | Everything else hangs on it |
| PC-2 | Per-project list | R1a | terminal | Reads transcripts already on disk |
| PC-3 | New conversation and trust | R1a | terminal | Today's launch; the consent gate is required before any R1b start |
| PC-4 | Rename | R1a | terminal | Metadata only |
| PC-5 | Resume | R1a | terminal | Resume flags exist |
| PC-6 | Archive | R1a | terminal | Metadata only; keeps the list usable |
| PC-7 | Title search and filter | R1a | terminal | Titles are already read |
| PC-8 | Full-text search | L | terminal | Needs an index |
| PC-9 | Pin | L | terminal | Search and archive cover it at first |
| PC-10 | Fork | L | structured | Agent-specific; not needed to chat |
| PC-11 | Close and close all | R1a | terminal | Exists; records must survive it |
| PC-12 | Unread and needs-you | R1a | terminal | Heuristic on terminals, exact from R1b |
| PC-13 | Delete transcript | N | - | Irreversible |
| PC-14 | Terminal-only agents | R1a | terminal | Honest fallback |
| CA-1 | Composer | R1a | terminal | Writes to the terminal; delivery unconfirmed |
| CA-2 | Editable queue | R1b | structured | Needs a reliable turn end |
| CA-3 | Steer | L | structured | Queue covers the common case |
| CA-4 | Stop | R1a | terminal | Interrupt key, unconfirmed; confirmed stop in R1b |
| CA-5 | Send again (retry later) | R1b | structured | Needs to know a turn failed |
| CA-6 | Edit and rewind | L | structured | File effects need care |
| CA-7 | Model and effort | R1b | structured | Needs values reported and set |
| CA-8 | Permission mode | R1b | structured | Must be shown exactly |
| CA-9 | Continue on another account | R1a | terminal | Handoff exists; only the record link is new |
| CA-10 | Images and @file | R1a | terminal | Paths can be pasted today |
| CA-11 | Drag and drop files | L | terminal | @file covers it |
| CA-12 | Slash command list | L | structured | Monitor runs every command meanwhile |
| CA-13 | Send-to-agent to composer | R1a | terminal | Existing buttons must keep working |
| CA-14 | Presets, context, voice | L | terminal | Convenience |
| AQ-1 | Approve or deny | R1b | structured | Exact request only comes from a protocol |
| AQ-2 | Questions and plans | R1b | structured | Same |
| AQ-3 | Needs-you list | R1a | terminal | Waiting flags exist; inline answers in R1b |
| AQ-4 | Waiting is durable | R1b | structured | Terminal prompts already wait; notify swarm approvals in R1a |
| AQ-5 | Autopilot in chat | L | structured | An unanswered card is the safe default |
| AQ-6 | Approve all | N | - | Approves the unread |
| CR-1 | Turn changes | R1b | structured | Needs tool events |
| CR-2 | Working changes and Git | R1a | terminal | Exists |
| CR-3 | Undo a turn | L | structured | Can destroy work |
| CR-4 | Line comments | L | terminal | Code selection covers one at a time |
| CR-5 | Per-hunk accept | N | - | Partial reverts |
| PW-1 | Shared-folder notice | R1a | terminal | Cheap and prevents surprises |
| PW-2 | Worktrees | L | terminal | Large setup and cleanup surface |
| PW-3 | Auto merge | N | - | Git and review cover it |
| SW-1 | Swarms visible | R1a | terminal | Swarms are terminal runs today |
| SW-2 | Lead chat with worker cards | L | structured | Needs event-based swarms |
| SW-3 | Start or promote from Chat | L | terminal | Monitor does it |
| SW-4 | Nested subagent view | L | structured | Approvals still surface through AQ-1 |
| SW-5 | Assistant on chat runs | R1b | structured | Breaks only once a second driver exists |
| TL-1 | Reuse the rail | R1a | terminal | Exists |
| TL-2 | Tasks from Chat | R1a | terminal | Screen code today, final message in R1b |
| TL-3 | Limits in context | R1a | terminal | Readers exist |
| TL-4 | Context size and compaction | L | structured | Informational |
| TL-5 | Cost figures | L | terminal | Informational |
| TL-6 | Export (copy is R1a) | L | terminal | Copy covers it |
| NT-1 | What notifies | R1a | terminal | Needs-you, done, failed; limit in R1b |
| NT-2 | Click opens conversation | R1a | terminal | Small fix |
| NT-3 | In-app signal | R1a | terminal | Alerts are hidden while focused |
| NT-4 | Mute (sounds, push: N) | L | terminal | Not needed yet |
| FS-1 | Failure states | R1a + R1b | terminal then structured | Process rows first, protocol rows with R1b |
| FS-2 | CLI's own auto-continue | R1a | terminal | Must not read as failed |
| FS-3 | Lazify auto-continue | L | structured | Unattended spend |
| FS-4 | Account rotation | N | - | Never unasked |

## 2. Terms and invariants

- **Project**: a synced project folder.
- **Conversation**: one agent transcript plus Lazify's own metadata. Key:
  `agentId + accountId + sessionId`. `sessionId` alone isn't unique, because
  a transcript handoff copies the same id into another account
  (`src/shared/lib/agents/handoff/handoff.ts:21-23,93-115`).
- **Run**: a live process bound to a conversation.
- **Driver**: whatever writes to that run (the terminal panel or the chat).
- **Turn**: one user message and everything until the agent hands back.

Invariants for every requirement below:

- **I-1 One driver.** A conversation never has two processes writing its
  transcript. Codex refuses a second writer and offers to fork
  (`docs/features/codex-lead-probe.md:9-13`), and Claude documents that one
  session open twice can lose messages (section 5, [13]).
- **I-2 Views don't touch processes.** Switching between Monitor and Chat
  never starts, stops, restarts or types into anything. Monitor navigation
  already has this rule (`docs/features/live-monitor-projects.md:17-18`).
- **I-3 The CLI owns the transcript.** Lazify stores metadata only, and never
  edits or deletes a transcript. (Handoff's copy into an app-owned account
  folder is the one existing write.)
- **I-4 No silent file changes.** Nothing in Chat reverts, deletes or moves
  project files without a confirmation that names them.
- **I-5 No false state.** A message shows as sent only when the agent has
  accepted it. "Unknown" is shown as unknown.

If Chat renders over the same PTY run (transcript in, keystrokes out), I-1 and
I-2 are free but I-5 is weak: a PTY write never confirms a turn
(`docs/features/swarm-monitor-workspaces.md:59-80`). If Chat drives a
structured protocol, I-5 is strong but a live conversation can only be shown
read-only in the other view, with an explicit **Move here** that waits for
idle, ends the old process and resumes (the same shape as `promote`,
`src/features/agents/hooks/use-monitor-panels.ts:323`). Which transport to use
is outside this file; the requirements below say where they depend on it.

## 3. What Lazify already has

### 3.1 Inventory and reuse

"As is" = usable unchanged for a chat conversation in the project folder.
"Adapt" = the logic is reusable but assumes a terminal or a monitor panel.

| Area | What exists today | Where (verified) | Reuse |
| --- | --- | --- | --- |
| Tool rail | Debug/scripts, Changes, Git, Files, Env, Tasks, Activity, Usage panels and Preview, fed by the selected monitor panel | `components/AgentRailPanels.tsx:96-180`, `components/AgentToolRail.tsx:105-175` | Adapt: feed it "current conversation" |
| Files | File tree, reveal, send path to terminal | `components/files/AgentFilesPanel.tsx` | Adapt: "add to composer" |
| Changes | Files changed since an in-memory per-project baseline; compares status and line counts only; polls every 4 s | `hooks/use-agent-changes.ts:6-13` | As is for "working changes"; can't do per-turn |
| Diffs | Working changes and per-file unified diff; shadow git repo for non-git folders; diff cut at 400,000 characters | `src/shared/lib/git/agent-changes.ts:18,107,208,283` | As is |
| Git | Stage, unstage, discard, commit, push, pull, branch status | `src/shared/lib/git/git-actions.ts:39-175`, `components/git/AgentGitModal.tsx:17-31` | As is. Discard runs `git clean -fd` on untracked paths (`git-actions.ts:108`) |
| Preview | Embedded preview of a detected dev server URL | `components/preview/AgentPreviewPanel.tsx`, `hooks/use-preview-url.ts` | As is |
| Scripts | Script discovery incl. sub-projects, run/stop/restart, Run picker | `src/platform/scripts.ts:57-133`, `components/RunScriptPicker.tsx` | As is (stays terminal output) |
| Env | Per-project env panel | `components/env/AgentEnvPanel.tsx` | As is |
| Tasks | Store, statuses, run history, send to agent, completion by a printed code | `src/platform/tasks.ts:16-25`, `src/shared/lib/tasks/task-completion.ts:1-30`, `hooks/use-task-completion.ts:12-22`, `src/features/tasks/components/SendTaskModal.tsx:46-67` | Adapt: completion reads the terminal screen |
| Activity | Last 200 waiting/done/autopilot events, in memory, read marker | `hooks/use-agent-activity.ts` | Adapt: add failed and limit events; persist unread |
| Attention | Screen heuristics; done after 5 s settled or 20 s quiet | `src/shared/lib/agents/attention-detector.ts:27,37`, `terminal-intent.ts` | Replace with protocol events for chat; keep for Monitor |
| Notifications | System notification + Dock bounce when unfocused; in-app done toast | `src/platform/agents.ts:105-113`, `components/AgentDoneToast.tsx:36-40` | Adapt: click only handles `agent-done:` ids (`agents.ts:190-199`) |
| Autopilot | Per-project opt-out; pure verdict function with destructive guards; widening options never picked | `src/shared/lib/agents/autopilot-policy.ts:254,273`, `autopilot-store.ts:8-15` | Adapt: the verdict is pure; the input is a parsed screen (`prompt-parser.ts:189`) |
| Lazify approvals | Swarm start/message/app approvals in memory, 120 s timeout, per-project "allowed" list, assistant pre-approval with destructive-text check | `lib/swarm/swarm-approval.ts:4-6,83,109`, `components/swarm/SwarmBridge.tsx:113,198-218` | Adapt: join the needs-you list. No system notification is sent (no `notify`/`attention` call in `SwarmBridge.tsx` or `swarm-approval.ts`) |
| Usage and limits | Token totals per account and model, limit windows, budgets | `docs/features/agent-usage-report.md`, `components/usage/` | As is. Codex live limit is Default-only (`src/features/agents/AGENTS.md:61`) |
| Accounts | Isolated config folders, sign-in state, per-account history; launch under chosen account | `src/platform/agents.ts:274-336`, `src/shared/lib/agents/account-identity.ts:99-116`, `lib/swarm/swarm-accounts.ts:25-37` | As is |
| Handoff | Continue on another account or agent: transcript copy (Claude to a named account) or a redacted brief of the last 20 turns | `src/shared/lib/agents/handoff/handoff.ts:69-115`, `components/handoff/continue-session.ts` | As is, but the brief is pasted into a terminal |
| History and resume | Newest 15 per project, title = first prompt (160 chars), exact `cwd` match, at most 400 Codex files probed; resume for Claude and Codex only | `src/shared/lib/agents/agent-sessions.ts:27,40,249,269`, `agent-registry.ts:71-76`, `components/agent-picker/ResumeSessionList.tsx:31-45` | Adapt: paging, search, records |
| Conversation id | Claude: chosen at launch. Codex: guessed from creation time | `src/platform/agents.ts:292,338-382`, `docs/chain-sdk-requests/33-*.md` | Adapt: a structured protocol would report it |
| Monitor organisation | Panels, rename by run, workspaces (swarm/task), per-project scope, close all in a project | `hooks/monitor-session-registry.ts`, `use-monitor-panels.ts:480`, `docs/features/live-monitor-projects.md:58-68` | Adapt: move name and grouping to the conversation record |
| Send to agent | Dialog for code selection, file or prepared text; pastes into a terminal | `components/send-to-agent/SendToAgentDialog.tsx` | Adapt: target a composer |
| Composer pieces | Clipboard image to temp PNG; project search; prompt presets and context entries; voice input | `src/platform/system.ts:34-45`, `src/platform/projects.ts:28`, `src/platform/prompts.ts:31-45`, `hooks/use-voice-input.ts` | As is |
| Queue | In-memory FIFO with cancel, released when `busy` clears; used by the assistant | `components/assistant/use-request-queue.ts` | Adapt: per conversation, editable, persisted |
| Swarms | Lead + workers, scopes, approval, completion/blocked lines, done notices, release/stop, summary | `lib/swarm/swarm-tools.ts`, `docs/features/swarm-leadership.md`, `swarm-done-notices.md` | Adapt (section 4.6) |
| Assistant | Lists, reads, messages, starts and hands off sessions; tasks tools | `lib/assistant/sessions/session-tools.ts:65-160`, `handoff/handoff-tool.ts:11`, `tasks/task-tools.ts:151-169` | Adapt: its `SessionPort` reads backlog and writes PTY |
| Lint findings | Claude gets a PostToolUse hook and a system-prompt line at launch | `src/shared/lib/agents/session-lint.ts` | As is if launch flags are passed (inferred) |
| Folder trust | Read Claude's per-folder trust; write it for named accounts. Default's `~/.claude.json` is declared read-only, so that write should fail (inferred from `package.json`) | `src/shared/lib/agents/folder-trust.ts:23-33` | Adapt: any trusted ancestor counts, too loose to gate a non-interactive start (`01-claude-transport.md`, section 7) |
| Prior chat UI | Mneme and Chronos run `claude`/`codex` with stream-json over `processRunner`; Chronos restores a chat and marks an interrupted turn | `mneme/src/features/agent-chat/lib/runTurn.ts:646`, `chronos/src/features/agent/chatStore.ts:100-200` | Reference for turn handling |

(`components/`, `hooks/`, `lib/` without a prefix are under `src/features/agents/`.)

Where docs disagree with code: `docs/features/agent-accounts.md:33-34` and
`agent-accounts-settings.md` say live limit percentages are Default-only;
`src/features/agents/AGENTS.md:47-61` says Claude's are now per account and
only Codex's are Default-only. This file follows `AGENTS.md`.

### 3.2 Behaviour that depends on the terminal today (parity checklist)

Each row needs an answer for chat-driven (structured) conversations before
R1b. R1a keeps today's terminal behaviour.

| Behaviour | Trigger today | Needed for chat |
| --- | --- | --- |
| Needs-you flag, sidebar/session state | Screen heuristics | Approval/question events (R1b) |
| Done notification, toast, activity entry | `AttentionDetector` turn end (`src/platform/agents.ts:139-155`) | Turn-completed event (R1b) |
| Keep computer awake while working | Detector busy changes | Turn start/end (R1b) |
| Format after turn | Same callback (`agents.ts:146`) | Turn end (R1b) |
| Exit/failed alert | Script status | Process exit (R1b) |
| Task "done" | `LAZIFY-TASK-DONE <code>` on screen | Same line in the final message (R1b) |
| Swarm completion/blocked | Marker lines on screen | Later while swarm runs stay terminal-driven |
| Assistant overview/read/send/start | PTY backlog and write | One session interface over both drivers (R1b) |
| Autopilot | Parsed screen prompt | Structured request (Later) |
| Unsent-draft protection for notices | Typed keystrokes (`src/platform/unsent-text.ts`) | Composer is not empty (Later, with swarms) |
| Send to agent, task send, handoff brief | Bracketed paste | Insert into composer / send as message (R1b) |

## 4. Requirements

Ranks are those of the table above. Every R1a, R1b and L item has acceptance
criteria.

### 4.1 Projects and conversations

**PC-1 Durable conversation record. R1a.**
Stores: key, project path, user title, created/last-activity/last-seen times,
pinned, archived, origin (new, resumed, fork, handoff, swarm worker/lead) and
parent, draft, queued messages. Kept in app storage
(`src/platform/database.ts`), not `localStorage`. A run with no session id yet
(Codex) has a provisional record that adopts the id when known.
*Why:* every item below needs it. *Gap:* new migration.
*Accept:* rename, restart the app: title, archived state and draft are intact.
The same session id under two accounts gives two records. Deleting the record
store loses no transcript, and history rebuilds.

**PC-2 Per-project conversation list. R1a.**
Shows running conversations and history across all accounts and both agents,
newest activity first, each with agent, account, state and time. Includes
conversations started outside Lazify or in Monitor. Loads in pages; no silent
cap. Sidechain/subagent records and boilerplate-only sessions are not listed
as separate conversations.
*Gap:* `listAccountSessions` caps at 15 and 400 Codex files.
*Accept:* a project with 100 synthetic transcripts can be paged to the last
one; a session started in a Monitor panel appears once, marked running; the
Electron session golden fixture still passes.

**PC-3 New conversation. R1a.**
Picks agent, account (default: last used), and optionally model, effort and
permission mode. A signed-out login is refused before anything starts, reusing
`resolveAccount`. An untrusted Claude folder is explained and handled, not left
on a hidden prompt. A structured `claude -p` run shows **no** trust dialog and
runs the project's hooks and `.mcp.json` servers
(`01-claude-transport.md`, section 1), so Lazify must check trust itself and
ask before the first start. The existing check is too loose for this: it
accepts any trusted ancestor, so make it git-root aware. Keep the consent in
Lazify's own storage: Default's Claude config can't be written.
*Accept:* choosing a signed-out account shows which login and how to sign in,
and starts no process. In an untrusted folder nothing starts, and no project
hook runs, until the user agrees. No conversation record remains for a launch that failed.

**PC-4 Titles and rename. R1a.**
Default title is the first prompt (as today); the user's title wins and shows
in Monitor too. Renaming doesn't write to the CLI's transcript.
*Accept:* rename in Chat shows in the Monitor panel header and resume list, and
survives a restart of the run.

**PC-5 Resume. R1a.**
Sending in an idle historical conversation resumes it under the account that
owns the transcript. If it is already open in any run, Chat focuses that
instead (I-1).
*Accept:* two clicks to resume never produce two processes; a resumed
conversation keeps its key, title and account.

**PC-6 Archive and unarchive. R1a.**
Hides from the default list; reversible; touches no file. Archiving a running
conversation asks to stop it first. Lazify's archive is its own flag (it does
not call `codex archive`, which would differ per agent).
*Accept:* archived items are absent from the list and attention counts, present
under Archived, and their transcript bytes are unchanged.

**PC-7 Search by title and filter. R1a.**
Search titles and first prompts in one project or all projects; filter by
agent, account, running, needs you, archived.
*Accept:* a match older than the first page is found; no transcript body is
needed for the result.

**PC-8 Full-text search. L.**
*Why later:* transcripts run to megabytes and only heads are read today; needs
an index. *Accept:* a phrase from the middle of an old conversation is found
within 2 s on 500 transcripts.

**PC-9 Pin. L.** Pinned first within a project.
*Why later:* search and archive cover findability at first.
*Accept:* pins keep their order and survive restart.

**PC-10 Fork. L.**
New conversation from the whole history (or a chosen turn), original
untouched. Files are not rewound, and the UI says so. *Depends on:* agent
support (Claude `--resume` with `--fork-session`; Codex `thread/fork` with
`lastTurnId`, both seen locally). Offered only where supported.
*Accept:* two records, two session ids; a message in one doesn't appear in the
other; working tree unchanged by forking.

**PC-11 Close and close all. R1a.**
**Close** ends the process; the conversation stays and can be resumed.
**Close all in project** keeps today's behaviour: confirm with project name and
count, stop leads, workers, solos and scripts, skip the hidden assistant. It
never deletes history. Closing a working conversation says the turn will be
cut off.
*Accept:* after close all, no run for that project remains in
`listSessions`/the chat process list and every conversation is still listed.

**PC-12 Unread and needs-you. R1a.**
Exactly one state per conversation: *needs you* (approval, question, plan),
*failed*, *working*, *unread* (finished or errored since last seen), *idle*.
Precedence in that order. Project rows show the counts. "Seen" means the
conversation was on screen in a focused window after the change.
*Why:* today waiting is a per-run flag and done is a toast; nothing says what
you haven't read.
*Accept:* a turn finishing while another conversation is open marks it unread;
opening it clears it; state survives restart; an unfocused window never marks
anything seen.

**PC-13 Delete conversation. N.**
Deleting CLI transcripts is irreversible, breaks I-3, and Default's folders are
read-only to the app (`package.json` `chain.readOnlyFolders`). Archive covers
the need.

**PC-14 Agents without structured support. R1a.**
Lazify has resume and transcript reading only for Claude and Codex; structured
modes of the others weren't researched (the process-runner contract names
Gemini CLI as a chat backend). Gemini, Copilot, Cursor CLI and custom commands
stay Monitor-only. They appear
in the project list while running, marked "Terminal only", and open in
Monitor. No fake chat.
*Accept:* starting a custom agent from Chat opens its terminal and says why.

### 4.2 Conversation actions

**CA-1 Composer. R1a.** Multi-line, Return to send and Shift+Return for a line
break (IME composition never submits), one draft per conversation. `/text` the
chat can't run is never silently swallowed.
*Accept:* switch conversations, views and restart: each draft is unchanged.

**CA-2 Queue while working. R1b.**
A message sent during a turn is queued, shown as queued, editable, removable,
reorderable not required. Lazify holds queued messages until the turn ends, because a CLI's own queue may
deliver them inside the running turn. Items go one per turn, in order. The queue pauses,
never auto-sends, after Stop, an error, a limit, sign-out, or while an
approval or question is open.
*Reuse:* shape of `use-request-queue.ts`. *Why:* a PTY paste into a busy TUI
can't be edited or confirmed.
*Accept:* two queued messages arrive as two turns in order; a removed one
never arrives; after Stop both remain and nothing is sent.

**CA-3 Steer (add to the running turn). L.**
Only where the protocol supports it (Codex `turn/steer`, seen in the local
schema). Never emulated by interrupting.
*Why later:* transport dependent, and queue covers the common case.
*Accept:* a steered message changes the current turn; if the turn just ended it
is queued or sent as a new turn, and the UI says which.

**CA-4 Stop. R1a.**
Ends the current turn, keeps the conversation usable, keeps partial output and
says which tool calls were cut off. Pending approvals are cancelled. If the
agent can't interrupt, a second explicit action ends the process and the next
message resumes. Keyboard accessible.
*Accept:* stop during a long command: within 5 s state is idle, the command's
process tree is gone, the next message works with prior context.

**CA-5 Send again after failure. R1b. Retry/regenerate a successful turn. L.**
A failed turn offers **Send again** with the same text and attachments, never
automatically. Retry says that earlier file changes stay.
*Accept:* kill the process mid-turn; one click resends once; no duplicate.
Retry (L): warns about kept file changes first and sends the same prompt once.

**CA-6 Edit and resend / rewind. L.**
Creates a fork before the edited turn (never rewrites history in place) and
leaves files alone by default, listing files changed since that point with a
link to review. (Claude can also restore files, but not Bash-only changes or
most subagent edits, so any such option must say that.) Offered only where the agent supports it (Codex `thread/revert` says in
its own schema that it "does not revert local file changes").
*Accept:* the original conversation is intact; no file changes on edit.

**CA-7 Model and effort. R1b.**
Show the values in force. Choose at start; change takes effect from the next
turn and is recorded in the conversation. Lists come from the CLI where it can
report them; no hard-coded model list. *Depends on:* transport (Codex
`turn/start` accepts `model` and `effort`).
*Accept:* change model while idle: the next turn reports the new model. A
rejected value keeps the old one and says why.

**CA-8 Permission mode. R1b.**
Always visible. Names match the agent's own modes and say what runs without
asking. Changing applies from the next turn (or immediately if the protocol
says so). Modes that skip all prompts need a confirmation and are never the
remembered default.
*Accept:* in a plan/read-only mode, a write produces no file change; the mode
survives view switching and resume shows the mode actually used.

**CA-9 Account. R1a as handoff, not as a setting.**
A conversation's account doesn't change. **Continue on another account or
agent** reuses `prepareHandoff`, says whether history or a brief moved, and
links the two records.
*Accept:* the old conversation is untouched; the new one shows its origin; a
brief is shown for review before it is sent.

**CA-10 Images and @file. R1a.**
Paste an image (existing `saveClipboardImage`); `@` searches project files and
inserts a project-relative path. Attachments are listed before sending and
removable. A file outside the project is refused or explicitly confirmed.
`.env` and credential files get a warning.
*Accept:* a pasted screenshot is described by the agent; `@` finds a nested
file; removed attachments aren't sent.

**CA-11 Drag and drop, and any-file attachments. L.**
*Accept:* dropping a project file inserts its mention.

**CA-12 Slash commands. L.**
List only commands that will work in this conversation, as reported by the
agent. Commands that need the terminal UI say "Open in Monitor". Unknown
`/text` is never silently swallowed. The app-level actions (model, mode,
account, resume) have real controls instead of commands.
*Accept:* every listed command does something visible; `/nonsense` produces an
error or is sent as text, and the UI says which.

**CA-13 Send-to-agent into a composer. R1a.**
Code selections, files, diagnostics, preset text, tasks and lint findings can
target a chat conversation. They are inserted, not sent, unless the caller
asked to submit (the existing `submit` flag).
*Why:* otherwise existing buttons break for chat conversations.
*Accept:* each current entry point can deliver to a chat conversation in the
same project.

**CA-14 Prompt presets, context entries, voice in composer. L.**
*Accept:* inserting a preset leaves the draft editable and unsent.

### 4.3 Approvals and questions

**AQ-1 Approve or deny a tool action. R1b.**
Shows the exact command or diff, the folder, and why it asks. Actions: **Allow
once**, **Deny** (optional reason sent to the agent), and a wider grant only
when the agent offers one, labelled with its real scope ("this session", "these
files", "always in this project"). No default button that Return can hit by accident. One answer per
request; a stale card says it was already resolved.
*Depends on:* a protocol that reports requests (Codex
`item/commandExecution/requestApproval`, `item/fileChange/requestApproval`,
`item/permissions/requestApproval`).
*Accept:* deny leaves the file unchanged and the agent gets the reason; double
click sends one decision; a long command is fully viewable before approving.

**AQ-2 Questions and plan approval. R1b.**
Multiple-choice (single/multi), free-text, and "approve this plan / keep
planning". The composer stays usable but its text doesn't count as an answer
unless the user says so. Secrets typed as answers are not stored in Lazify.
*Accept:* each question type round-trips; dismissing the view doesn't answer.

**AQ-3 One "needs you" list across projects. R1a.**
Lists every waiting approval, question, plan, Lazify swarm approval and failed
conversation, oldest first, with project, conversation and age. Opening one
goes to it. Answering inline is allowed only when the full request is shown.
*Why:* an approval in project B is invisible while working in project A; macOS
notifications are suppressed while the app is focused (`agents.ts:107-108`).
*Accept:* two requests in two projects both appear; answering one leaves the
other; Monitor panels that are waiting are listed too.

**AQ-4 Waiting is durable. R1b.**
Agent requests don't time out in Lazify. Changing view, project or window never
declines or approves. If the process or page goes away, the card becomes
"expired: resend or resume", never "approved". Lazify's own swarm approvals
keep their 120 s limit (the caller's handler deadline is short,
`docs/features/swarm-done-notices.md:60-62`) but show the countdown and
notify.
*Accept:* leave a request for 30 minutes, then approve: the action runs.

**AQ-5 Autopilot for chat requests. L.**
Until then a chat approval card simply waits for the user. Later: run `decideAutopilot` on structured requests with the
same holds, and log every answer in the conversation.
*Accept:* `rm -rf` and `git push` are always held; a widening option is
never chosen.

**AQ-6 Approve-all across conversations. N.** One click would approve things
the user hasn't read, against the project's autopilot rules. A per-project
allow list for agent tools is also **N**: the CLIs have their own permission
rules, and two rule systems would disagree.

### 4.4 Changes and review

**CR-1 What this turn changed. R1b.**
After each turn: files touched by the agent's edit tools, with each edit's
diff, taken from the turn's events. If the turn also ran commands, say that
commands may have changed other files and link to working changes. Never claim
the list is complete when it can't be.
*Why this source:* `useAgentChanges` has one baseline per project and compares
status and line counts, so it can't separate turns or parallel agents, and
misses an edit that keeps the counts. *Depends on:* tool/diff events (Codex
also sends a turn-level `turn/diff/updated`).
*Accept:* two agents editing different files each list only their own; editing
a line without changing counts is listed; a diff over the size limit says it
is cut.

**CR-2 Working changes and Git. R1a (reuse).**
The current Changes and Git panels, scoped to the conversation's folder.
*Accept:* same results as Monitor for the same folder; discard still confirms.

**CR-3 Turn snapshots and "undo this turn". L.**
Snapshot with git objects before and after a turn (the shadow-repo technique
extended to real repos without touching index, stash or branches). Undo is
offered only when no one else changed those files since, shows the file list,
and refuses otherwise.
*Why later:* the user often has uncommitted work and several agents share the
folder; a wrong undo destroys work.
*Accept:* undo restores exactly the turn's changes; with a later edit to one of
the files it refuses; `git status`/stash list are otherwise unchanged.

**CR-4 Line comments back to the agent. L.**
Select diff lines, comment, batch into the composer.
*Why later:* CA-13 plus the existing code selection covers one at a time.
*Accept:* three comments arrive in one message with path and line.

**CR-5 Accept/reject per hunk. N.** The files are already written, so "reject"
is a revert with partial-patch failure modes. Staging in the Git panel and
asking the agent to change something cover it.

### 4.5 Parallel agents and worktrees

**PW-1 Several conversations in one folder. R1a.**
Allowed, as today. When another run is working in the same folder, say so
before starting or sending, and on the turn's change list.
*Accept:* the notice appears with two working conversations and goes when one
stops.

**PW-2 Optional worktree per conversation. L.** Behaviour:

- Opt-in at creation, git projects only; default stays the project folder.
- Created outside the project under the app data folder, on a new branch from a
  chosen base. Uncommitted changes are **not** carried over by default, and
  the dialog says so (Codex applies them; offering that is an option).
- Untracked needs (`.env`, installed dependencies) are not there. An explicit
  per-project setup step: files to copy, seeded from `.worktreeinclude` if
  present (the user confirms the list) and one setup script run visibly.
- The conversation shows its worktree and branch; Files, Changes, Git,
  Scripts and Preview follow it. Dev-server ports must not collide.
- History stays listed under the parent project although transcripts are filed
  by the worktree path (`agent-sessions.ts:113,249`).
- Folder trust is handled for the new path.
- Cleanup: never automatic for a worktree with uncommitted or unmerged work.
  Removal lists what would be lost and keeps the branch unless asked.

*Why later:* a large surface (setup, env, ports, history mapping, cleanup) for
a case scoped swarms already partly cover. *Capability:* none apparently needed,
because `git` runs in the project grant and the worktree sits inside the app's
own grant (inferred; also raised in `docs/features/agent-mode-improvements.md:63-67`).
*Accept:* two agents edit the same file in two worktrees without touching each
other or the main checkout; removing a dirty worktree is refused without a
second confirmation; the conversation is still readable after removal.

**PW-3 Automatic merge or "pick the best of N". N.** Merging is a review
decision git tools already handle; running N copies multiplies cost.

### 4.6 Swarms, lead and workers

What makes chat different here: delivery is a paste plus a guessed Return,
completion is a marker line on screen, a lead's access is an in-memory bearer
that dies on reload, and a running CLI can't pick up lead tools without a
restart (`docs/features/swarm-leadership.md:7-60`,
`docs/features/swarm-monitor-workspaces.md:59-80`).

**SW-1 Swarms are visible in Chat. R1a.**
Lead and workers are grouped under the operation name, with each worker's role,
scope and state (running, waiting, blocked, reported, finished, failed,
stopped), and the lead's summary labelled as the agent's own report. Their
needs-you items join AQ-3. Reading uses the transcript; driving them stays in
Monitor ("Open in Monitor") through the existing gated paths. Workers of a
released swarm remain as history.
*Accept:* a running 2-worker swarm shows one group with correct states; no
chat action bypasses swarm approval or writes into a worker unapproved.

**SW-2 Lead conversation in Chat with worker cards. L.**
The lead's chat shows approvals, launches, done/blocked notices and summary as
structured items; follow-ups to a worker still ask. Requires swarm delivery and
completion to work from events rather than screen markers.
*Accept:* a swarm completes end to end without any screen parsing; reload
revokes access and says so.

**SW-3 Starting a swarm or promoting a lead from Chat. L.** Promotion must say
what the restart loses (the lead's other MCP servers).
*Accept:* the warning lists them before restart.

**SW-4 Subagents inside one conversation. L.**
The agent's own subagents show as a nested, collapsible activity in the turn,
not as separate conversations; their approvals surface like any other.
*Accept:* a turn with a subagent shows one conversation and its result.

**SW-5 Assistant works on chat conversations. R1b.**
`agents_overview`, `agent_read`, `agent_send`, `agent_start`, `agent_handoff`
and task tools behave the same for both drivers, with the same approvals and
destructive-text check.
*Accept:* existing assistant tests pass against a chat-driven fake session.

### 4.7 Tooling panels

**TL-1 Reuse the rail. R1a.** Files, Changes, Git, Preview, Scripts, Env, Tasks,
Activity and Usage follow the current conversation's project. Scripts keep
their terminal output. A panel is never duplicated per view.
*Accept:* switching conversations across projects updates every panel; a
running dev server is not restarted by the switch.

**TL-2 Tasks from Chat. R1a.** Send a task to a new or existing conversation;
record the run; detect the completion line in the agent's final message with
the run's code; task runs link to the conversation (not only the run id) so the
link works after restart. Turn end alone never marks a task done (as today,
`use-agent-activity.ts`).
*Accept:* a task sent to a chat conversation completes and reports once; its
history entry opens that conversation next day.

**TL-3 Usage and limits in context. R1a.** The conversation shows its account's
limit state and reset time when known, and warns at the limit. Unknown is shown
as unknown (Codex named accounts have only what transcripts reported).
*Accept:* values match the Usage panel for the same account.

**TL-4 Context size and compaction. L (display only).** Show when the agent
reports context use or compacts; offer the agent's own compact command if
listed (CA-12). No estimate of Lazify's own.
*Accept:* a compaction appears as a marker in the conversation.

**TL-5 Per-conversation cost figures. L.**
*Accept:* totals equal the usage ledger for that session.

**TL-6 Export or share a conversation. L** (copy a message or a turn is R1a
table stakes; *accept:* the clipboard holds exactly that message's text).
Export must redact tokens with the existing redaction.
*Accept:* exported Markdown contains no token-like strings from a seeded test.

### 4.8 Notifications

**NT-1 What notifies. R1a.** Needs you, turn finished, turn or process failed,
limit reached. Never for the conversation on screen in a focused window. One
notification per event, replaced rather than stacked per conversation. Never
for the hidden assistant's run. Text carries project and conversation, not
message contents or commands.
*Accept:* each event while unfocused gives exactly one notification; none for
the visible conversation.

**NT-2 Click opens the conversation. R1a.** Today only done notifications
navigate (`agents.ts:190-199`). A click after reload or restart may only focus
the app (platform limit, attention contract).
*Accept:* in a built app, clicking each kind lands on that conversation.
`chain dev` shows no notifications (`chain-sdk` attention contract), so this is
tested in a `chain build`.

**NT-3 In-app signal. R1a.** Counts on the project and the needs-you list (PC-12,
AQ-3) while focused; a permission-denied state for notifications is explained
using `notificationPermission()`.
*Accept:* with notifications denied, every event is still visible in the app.

**NT-4 Per-project or per-conversation mute. L.** Accept: muted items still
count but don't notify. **Custom sounds, push, email: N** (not supported by
the attention capability; no need shown).

### 4.9 Failure, offline, limits, signed out

**FS-1. R1a + R1b.** Every state below is visible in the conversation and the list,
says what happened and what to do, keeps drafts and queue, and never retries or
switches account on its own.

| State | Detection | Behaviour | Accept |
| --- | --- | --- | --- |
| Agent not installed / too old for chat | Binary lookup, version or handshake | Say which and how to fix; offer Monitor | No blank chat |
| Signed out (before start) | `accountSignIn` | Refuse with the account name | No process started |
| Signed out (mid-conversation) | Agent auth error | Pause queue; "Sign in" opens that account's terminal; then Send again | Draft and queue intact |
| Rate or usage limit | Agent event/error; usage readers | Show reset time if reported; pause queue; offer handoff (never automatic) | Lazify sends nothing after the limit until the user acts |
| Offline / API unreachable | Agent's own error or retry events | "Can't reach the service", show retrying if the CLI retries, Stop available | No claim of "offline" without evidence |
| API overloaded / server error | Same | Show the message; Send again | One resend per click |
| Process crash or non-zero exit | Exit event | Failed, last error lines (redacted), Resume | Partial output kept |
| Malformed or unknown protocol message | Parser | Keep going; show an "unsupported event" item with Open in Monitor | A new event type never hides an approval silently: conversation goes to needs-you if a request can't be rendered |
| Silent for a long time | No events | Show elapsed time and Stop; never declare done | State stays working |
| Open elsewhere (second writer) | Codex conflict; own run registry | Block sending; offer wait, or Fork explicitly | No accidental fork |
| Transcript gone or unreadable | Read fails | Keep the record, say history is unavailable, offer a new conversation | No crash, no record loss |
| Project folder missing or not granted | `NOT_FOUND`/`NOT_GRANTED` | Say so; reconnect folder | No process started elsewhere |
| Page reload | — | Running chats reattach with no lost output (needs G1), or the turn is stopped cleanly and marked interrupted | **No process is left running that the UI doesn't show** |
| App quit / crash | — | Quit warns if turns are working. Next launch marks them interrupted and offers Resume | Nothing auto-resumes; the queue waits |
| App update restart | — | Same as quit | Same |

Offline pre-detection: no Chain capability reports network state. The webview's
own online flag may help as a hint but is **not** verified here.

**FS-2 Showing the CLI's own automatic continue. R1a.**
Terminal-driven runs only. Claude's docs say an **interactive** subscription
session can wait out a limit and continue by itself. Lazify doesn't turn that
on or off, sends nothing during the wait, and must not label the conversation
failed or done: show "waiting for reset" where it can tell, otherwise unknown,
with a way to open the terminal and cancel. Whether a `claude -p` run does the
same is **unverified**; check before R1b.
*Accept:* with a simulated wait, the conversation never reads failed or done,
and Lazify sends nothing.

**FS-3 Lazify's own auto-continue. L.** Opt-in per conversation, one attempt.
*Why later:* unattended spend. *Accept:* off by default; cancellable.

**FS-4 Automatic account rotation. N.** Switches accounts the user didn't ask
to switch; handoff already refuses to (`docs/features/agent-peers.md:49-51`).

## 5. How current tools handle this

Official docs, fetched 2026-12-25 by a research pass; none of the tools was run.
I re-checked against the live page: Claude's queue, checkpoint limits and
usage-limit wait; Codex steer, `thread/revert`, queue/steer and worktrees;
Cursor's cleanup warning and redirect; Zed's queue; Conductor's checkpoints.
Other cells rest on that pass alone. The web docs describe newer CLIs than
the installed Claude Code 2.1.267 (for example `Ctrl+Enter` for queued
messages needs 2.1.275 or later). **ND** = not documented in the pages read.
**CL** = changelog only, may have changed. `cursor.com/docs` now redirects to
`docs.grok.com/build/agents-window/`, so Cursor is cited there.

Link bases: CC `code.claude.com/docs/en/`, CX `learn.chatgpt.com/docs/`,
CU `docs.grok.com/build/agents-window/`, ZD `zed.dev/docs/ai/`,
CD `conductor.build/` (Conductor, a worktree-based manager).

### 5.1 Matrix

| Topic | Claude Code | Codex | Cursor | Zed | Conductor |
| --- | --- | --- | --- | --- | --- |
| Send while working | CLI queues; delivered after the current tool calls, same turn. `Up` takes queued items back; `Ctrl+Enter` sends now [1] | Steer (this run) or Queue (next); queued editable, reorderable. CLI: Enter steers, Tab queues [2][3] | Enter queues (reorderable); Steer at next tool call [4] | Queues until done; editable/removable; Steer only for Zed Agent, not external agents [5] | Queue or steer setting, editable, deletable (CL) [6] |
| Stop, retry, edit | `Esc` interrupts; `/rewind` restores code, conversation or both, prompt returns for editing. Not Bash-only changes, most subagent edits, symlinks [7] | `turn/interrupt`; `thread/revert` removes history, not files; review pane reverts diff, file or hunk [8][9]. Retry ND | Stop; checkpoints restore files only; fork to shorten history [10]. Retry ND | Stop; edit and resubmit any message [5]. File restore ND | Revert chat and changes (CL) [11]; checkpoints include your own edits in that span [12] |
| Resume, fork | Resume picker; `/branch`, `--fork-session`; one session in two terminals can lose messages [13] | `resume`, `fork`, fork up to a turn [8][14] | Fork chat or from a message; side chats [15] | History; fork ND [5] | Fork makes a new workspace with a chat summary (CL) [16] |
| Model, effort, mode mid-chat | All three changeable; `/model` from the next request [17][18] | Changeable; per turn on `turn/start`, not on steer [8][19] | Model and mode yes; effort ND [20] | Model, profile; external agents bring their own controls [5][21] | Plan, fast, thinking changeable [22] |
| Context and commands | `@` files, image paste, `/`, `!` [1] | `@`, images, `/`, `$` skills [14][23] | `@`, images, voice, `/` [20] | `@` many kinds, images, `/` [5] | `@` files and terminal, attachments, `/` (CL) [24] |
| Approvals, questions | Yes / don't ask again / No with comment; lifetime varies by tool (Bash: permanent per repo and command) [25]. Questions multiple choice plus Other [26] | accept, acceptForSession, decline, cancel; questions 1 to 3 with Other [8]; always-allow writes a rules file [27] | Run modes and allowlist; questions while working [28][4]. Scope options ND | Allow once, deny, always by tool or pattern [29] | Plan approval, questions, some tool prompts [22][30] |
| Pending across chats | Agent view groups "Needs input"; permission needs attaching [31] | Activity view lists waiting chats; `o` opens the thread [32][33] | ND | Sidebar status [34] | Jump to chats needing attention (CL) [35] |
| Review | Per-turn and working diffs; line comments batched (desktop) [1][36] | Unstaged/staged/commit/branch/last turn; stage or revert per hunk; line comments [9] | Diff view, accept or reject all; review findings [37] | Accept or reject per hunk [5] | Diff, per-turn view, line comments to agent [38][12] |
| Worktrees | Optional; `.worktreeinclude`; setup by hooks; dirty ones prompt, but deleting from agent view drops uncommitted work [39][31] | Optional; applies uncommitted changes; `.worktreeinclude`; setup script; snapshot before cleanup [40] | Setup JSON; automatic cleanup ignores git status and can remove uncommitted work [41] | Task hook; archive saves git state [34] | Worktree per workspace; files to copy, scripts, ports; archive saves state (CL) [42][43] |
| Organise | Rename, archive, filter; pin in agent view; unread ND on desktop [36][31] | Pin, rename, search, archive, mark unread [44][45] | Pin, search; unread ND [46][47] | Rename, archive, search; pin and unread ND [34] | Pin, mark unread, rename, archive (CL) [48][49] |
| Notifications | Finish when not viewing; hooks for permission and idle [36][50] | Turn end (never, background, always); separate permission and question toggles [32] | Mobile push; desktop ND [51] | Done or waiting when not visible [5] | Questions, permissions; click opens session (CL) [30][52] |
| Limits, signed out | Retries with countdown; limit shows reset time; can wait and continue automatically; "Please run /login" [53][54] | Error codes and `willRetry`; limits readable [8] | Limit notice with options [55] | External agents own sign-in; limit ND [21] | Optional auto-resume at reset (CL) [56] |
| Subagents | Shown as tool calls; prompts name the subagent [57] | Openable threads, summary in parent [33] | Final result only to parent [58] | Own context; rendering ND [59] | Collapsible, open in tab (CL) [60] |

[1] CC interactive-mode. [2] CX prompting. [3] CX developer-commands.
[4] CU agent/overview. [5] ZD agent-panel. [6] CD changelog/0.54.0-new-queue-diff-diffs.
[7] CC checkpointing. [8] CX app-server. [9] CX code-review.
[10] CU help/ai-features/agent. [11] CD changelog/0.19.0-checkpoints.
[12] CD docs/reference/checkpoints. [13] CC sessions. [14] CX developer-commands.
[15] CU help/ai-features/side-chats. [16] CD changelog/0.25.6-multiple-git-repos-fork-workspaces.
[17] CC model-config. [18] CC permission-modes. [19] CX permission-modes.
[20] CU agent/prompting. [21] ZD external-agents. [22] CD docs/concepts/agent-modes.
[23] CX image-inputs. [24] CD changelog/0.46.0-bug-fixes-instant-archiving-terminal.
[25] CC permissions. [26] CC tools-reference. [27] CX agent-configuration/rules.
[28] CU agent/security/run-modes. [29] ZD tool-permissions.
[30] CD changelog/0.45.0-file-previews-codex-personalities. [31] CC agent-view.
[32] CX notifications. [33] CX agent-configuration/subagents. [34] ZD parallel-agents.
[35] CD changelog/0.36.4-next-workspace. [36] CC desktop. [37] CU agent/agent-review.
[38] CD docs/reference/diff-viewer. [39] CC worktrees. [40] CX environments/git-worktrees.
[41] CU configuration/worktrees. [42] CD docs/reference/files-to-copy.
[43] CD changelog/0.33.5-better-archiving. [44] CX projects. [45] CX reference/commands.
[46] CU help/ai-features/multi-agent. [47] CU help/ai-features/conversation-search.
[48] CD changelog/0.25.3-pinned-workspaces.
[49] CD changelog/0.25.11-fetch-comments-from-github-mark-workspaces-as-unread.
[50] CC hooks. [51] CU cloud-agent/mobile. [52] CD changelog/0.78.0-introducing-conductor-cloud.
[53] CC errors. [54] CC interactive-mode#wait-for-a-usage-limit-to-reset.
[55] CU help/models-and-usage/usage-limits.
[56] CD changelog/0.99.0-auto-resume-for-claude-code-and-codex.
[57] CC sub-agents. [58] CU subagents. [59] ZD tools.
[60] CD changelog/0.99.0-auto-resume-for-claude-code-and-codex and 0.51.0.

### 5.2 What this means here

- **Common ground, so users will expect it:** queue or steer plus a separate
  stop; take back a queued message; change model mid-conversation; `@`, `/`
  and images; a diff beside the conversation; archive rather than delete;
  notify on done and needs-you.
- **"Queue" doesn't mean one thing.** Claude's CLI queue reaches the agent
  inside the running turn; Codex's Queue waits for the next run; Codex CLI's
  Enter steers. CA-2 must promise "sent after this turn", and a Monitor panel
  of the same session behaves as the CLI does.
- **Undo restores different things** (files, history, both). CA-6 and CR-3
  must say which, and what stays.
- **Approval scope varies.** Claude's "don't ask again" for a command is
  permanent for the repo and saved in `.claude/settings.local.json`, so AQ-1
  must say "always in this project", not "this session".
- **`.worktreeinclude` is shared** by Claude, Codex and Conductor. PW-2 should
  honour it instead of inventing a list, after showing what it would copy.
- **Worktree cleanup loses work** where it ignores git status (Cursor). PW-2's
  refusal rule stands.
- **Ranked lower here than some tools:** pin, line comments, rewind. These are
  choices about first-release size, not a claim nobody has them.

## 6. Rejected alternatives

| Alternative | Why rejected |
| --- | --- |
| Replace Monitor with Chat | Custom agents, the three other CLIs Lazify can't read or resume, swarms and login screens need a real terminal |
| Chat as a separate silo with its own sessions | Two histories, two needs-you states, double writers (I-1) |
| Keep identity on `runId` + `localStorage` | Pruned when a run ends; rename/pin/archive/unread would vanish |
| Lazify stores its own copy of messages as the source of truth | Drifts from the CLI's transcript; resume happens from the CLI's copy. A cache or index is fine |
| Render chat by parsing the terminal screen | Heuristic state (`attention-detector.ts`), violates I-5; approvals can't be shown exactly |
| Per-turn diffs from the existing baseline | Wrong with parallel agents and same-size edits (CR-1) |
| Revert files automatically on edit/rewind | Destroys uncommitted work (I-4) |
| Worktree by default | Missing env/dependencies surprise; the user's uncommitted work wouldn't be there |
| Send queued messages straight into a busy TUI | Not editable, not confirmable, behaviour differs per CLI |
| Delete transcripts from Lazify | Irreversible; PC-13 |
| Automatic cleanup of worktrees by count or age | Can remove uncommitted work (section 5) |

## 7. Capability gaps (described, not requested yet)

- **G1 Reattachable piped processes.** *Need:* after a page reload the app can
  list the processes it started with pipes, identify them (app metadata), get
  the output it missed with no gap or duplicate, write to stdin, stop them, and
  learn an exit that happened meanwhile. The terminal capability already
  behaves this way for PTYs. *Verified:* `processRunner` exposes only `run`,
  `launch` and the handle (`chain-sdk/capabilities/process-runner/contract.ts`);
  the native map of processes has no list or attach command
  (`chain-sdk/packages/cli/templates/lib.rs:968-978,1189-1217`); page reload
  releases folders, browser views and agent-server work but not processes
  (`lib.rs:100-121`), and they are killed only at app exit (`lib.rs:2473-2479`).
  *Inferred:* after reload the process runs on with no way to see or stop it.
  *Needed only if* the chosen transport uses piped processes. Until then, the
  app would have to stop chat processes before a reload, which it can't
  guarantee for a crash-reload.
- **G2 Codex session id at launch** already requested
  (`docs/chain-sdk-requests/33-*.md`); a structured protocol that returns the
  thread id would make it unnecessary for chat (inferred).
- Not needed: worktrees (inferred, PW-2), notifications (exist), storage
  (exists), images (exists).

## 8. Suggested order

**R1a, over terminal sessions**

1. Record, list, resume, rename, archive, search, close (PC-1 to PC-7, PC-11,
   PC-14).
2. Transcript view, composer, attachments, stop, send-to-agent, handoff (CA-1,
   4, 9, 10, 13).
3. State and needs-you, notifications (PC-12, AQ-3, NT-1 to 3).
4. Rail reuse, Git, tasks, limits, swarm grouping (TL-1 to 3, CR-2, PW-1,
   SW-1), process failure states (FS-1, FS-2).

**R1b, structured driver**

5. Decide G1 first. Then the session interface shared with Monitor and
   assistant (SW-5).
6. Approvals and questions (AQ-1, 2, 4).
7. Queue, model, mode, send again (CA-2, 5, 7, 8).
8. Turn changes (CR-1) and the protocol failure states (FS-1).

## 9. Verified and inferred

**Verified by reading** (files cited above): everything in section 3, the
absence of a list/attach command for piped processes, the reload hook, the
attention and folders/terminal/agent-server/process-runner contracts.

**Verified by running**, in a throwaway folder under `$TMPDIR`, no model call,
no sign-in, a throwaway `CODEX_HOME` for every Codex command:

- `claude --version` = 2.1.267; `claude --help` lists stream-json input/output,
  `--permission-mode`, `--permission-prompts`, `--effort`, `--model`,
  `--fork-session`, `--session-id`, `--worktree`.
- `codex --version` = 0.180.0; `codex --help` lists `queue`, `archive`, `fork`,
  `resume`, `app-server` (experimental).
- `codex app-server generate-json-schema`: methods `thread/start|resume|fork|
  archive|name/set|list|revert`, `turn/start|steer|interrupt`, approval and
  `requestUserInput` server requests, `turn/diff/updated`,
  `thread/status/changed` with `waitingOnApproval`/`waitingOnUserInput`.

`codex-lead-probe.md` was run on 0.179.0, so its behaviour may differ on 0.180.0.

**Inferred**, not tested: a reload orphans piped processes; worktrees need no
new capability; launch-time lint hooks work when Claude runs non-interactively;
a structured Codex thread id removes request 33 for chat.

**Not checked:** any live model turn; queue, interrupt, approval or resume
behaviour of either protocol; anything in a running or built app.

## 10. Risks and open questions

Questions for the lead or the user:

1. Transport: same PTY run for both views, or a structured process for Chat
   with **Move here**? It decides I-5, G1, AQ-1 and CR-1.
   `03-architecture.md` proposes shipping first as a transcript view over
   terminal sessions; the R1a/R1b split follows it. R1a has no chat approval
   cards: the user answers in the terminal.
2. Is G1 a blocker for R1b, or is "stop on reload" acceptable? Recommendation:
   request it first; an unseen agent editing files is the worst failure here.
3. Should a conversation started in Chat be able to show in Monitor as a live
   panel? With a structured driver it can't be a terminal.
4. Are swarms allowed to stay Monitor-driven (SW-1)? Recommended yes.
5. Should Lazify's archive also archive in the CLI? Recommended no.

Risks:

- Protocols change. `codex app-server` is marked experimental in `--help`.
- Subscription terms and billing may differ between interactive and
  non-interactive use of a CLI. Not researched here; see
  `01-claude-transport.md` section 6, which calls it an open risk.
- Title and history scanning gets slow at several hundred transcripts.
- Two drivers means two code paths for attention and completion until swarms
  move over; section 3.2 is the list to keep them equal.
- Persisting drafts and queued messages stores user text in app storage; offer
  deletion with the record.
