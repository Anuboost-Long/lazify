# Leader-driven swarms

A user explicitly launches a fresh lead, of an agent they choose, through Swarm access. An optional
task goes to that terminal once. The lead assigns scoped tasks using swarm_start,
collects reports and reads worker output, then summarizes in its own terminal.
Live Monitor should show this conversation first and route leader messages only
to that live run. Manual swarms and direct worker controls remain available.

Ownership depends on a distinct in-memory bearer for each explicit launch and
the exact run returned by openAgentTerminal. The shared server bearer identifies
no leader. Never persist the binding. Persist only display hints. Stop, exit,
replacement and reload must fail closed without resuming, replaying work or
renewing access. Keep existing approvals and show individual assignments.

Implementation spans lib/swarm, SwarmAccess, SwarmBridge, use-monitor-panels,
monitor-session-registry and AgentMonitorGrid under src/features/agents.
Uses the existing Chain agent server and terminal bridge. Acceptance requires
synthetic checks for separated callers, approval races, visible leadership,
follow-ups, expiration, ambiguous runs, reload and worker replacement.

## Implemented scope

Only explicit opt-in launches can own workspaces, for any agent with a lead wiring (Codex and Claude today; `LEAD_WIRING` in swarm-server.ts). The leader records its agent id, and a panel matches only if its source is that agent. The in-memory registry
in swarm-leaders.ts associates a per-launch bearer with one returned run after
a unique live panel match. A pending launch can discover the tools but cannot
call them. The shared bearer remains usable for unassociated workspaces.
Possession of the per-launch bearer is trusted within the process environment.
It does not attest an OS process or detect a conversation switch inside a CLI.

The selected workspace shows the lead first, keeps worker membership separate
and targets follow-ups by verified run. The leader can publish a plain-text
swarm_summary of up to 2,000 characters after settlement. This is the agent's
report, not independently verified evidence. The app cannot force a model to
delegate, read all results or publish a summary. A message to the leader leaves the previous
report visible. An approved worker follow-up clears it before dispatch,
even if delivery is subsequently cancelled. Restarting a worker
opens a fresh session without replay or a completion code. Generic leader
restart is blocked. There is no handoff or reattachment flow. A new launch
cannot take ownership of an old workspace.

## Using an open session as the lead

A running CLI cannot pick up the swarm server: its MCP wiring and per-launch
bearer are read only when the process starts. "Use this session" therefore
restarts that session's process in its own panel (`promote` in
use-monitor-panels), resuming its conversation, with a fresh bearer. The panel,
scrollback, size and name stay; the process does not. Claude's
`--strict-mcp-config` means the session's other MCP servers are not loaded
while it leads.

Which conversation a running session holds is only known when Lazify recorded
it at launch: a fresh Claude session is started with `--session-id <uuid>` and a
resumed one with `--resume <id>`, and either id is stored in the run's metadata
(`sessionId`). Only such a session is offered (`leadableSessions`), and only if
no other live run claims the same id. `promote` resumes exactly that transcript
and does nothing if it is not found. A session without a recorded id (started
before this, or any Codex session) is never offered and `promote` refuses it, even
when it is the only one of its agent: the newest transcript could belong to
anything. `promote` also refuses a session that is exited, hidden, a worker, in a
workspace or already a leader, and the launch fails closed (panel removed, nothing
attached) if the restart does not complete. A pinned session never spoken to has
no transcript yet, so it is refused too. Offered from Swarm access and from the AI
assistant card.
Exercised with mocked transport only (tests/features/agents/swarm-promote.test.tsx).

### Codex sessions (2026-12-23)

Codex runs sessions in a shared background server that outlives the terminal and
keeps a conversation open for about a minute after its last turn. A lead can't use
that server, so resuming such a session as the lead stopped on "This conversation is
open in another app" (`r` retry, `f` fork), and any `f` Lazify typed there forked it.
Evidence: `codex-lead-probe.md`.

- Every Codex session Lazify starts gets `--no-daemon` when the installed Codex
  lists it, so no server holds its conversation. An older Codex is started without it.
- A Codex lead starts with `agents.enabled=false`, so it can't use its built-in
  subagents, which copy the whole conversation and don't show in Lazify.
- Lazify doesn't type into that screen. A promotion whose instruction wasn't sent
  shows a toast saying what to press.
- A session promoted with no task is told to use `swarm_start` and to continue any
  work the restart interrupted.
- A resumed Codex session's id is recorded at launch, like Claude's.
- Sessions started before this, or outside Lazify, can still hit the screen once.

Only mocked transport, terminal and rendered fixtures have been exercised.
Live testing needs separate authorization, a trusted disposable project,
fresh opt-in access and explicit approval of each proposed start and message.

## Lifecycle and coordination regression contract

Register each worker as soon as its terminal returns, before sending input
or waiting for the rest of the batch. Reject reused IDs across workspaces.
Retire pending leader reservations on matching exit and check authority
again when a launch settles and before each delayed terminal write.
Serialize paste and Return per run. A follow-up invalidates that workspace's
summary and needs a new completion signal when reporting is enabled.
Identify the target workspace when messaging a lead with multiple swarms.
Use only the existing terminal bridge and synthetic event fixtures in
tests/features/agents/swarm-coordination.test.tsx.

## Exit, stop and publication contract

While an approved batch starts, retain terminal outcomes by exact run ID
until registration. Discard unmatched outcomes when the batch closes.
Never collect unrelated output. A worker already known to have exited
cannot receive its initial instruction.

A stop request blocks input and settlement until it resolves. The terminal
adapter must propagate kill failures, including timeout. Only a successful
SDK kill can trigger the app's killed notification. Independent terminal
exit evidence survives a rejected or delayed stop. A failed worker is
settled and its failure can be summarized.

Invalidate the affected publication on a terminal transition or first
accepted completion marker. Ordinary output and duplicate markers leave
it intact. A marker after exit is a defensive test case. Chain specifies
output before exit. Regression coverage uses the fake terminal in
tests/platform/scripts.test.ts and synthetic swarm coordination events.
