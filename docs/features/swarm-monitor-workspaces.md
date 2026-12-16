# Swarm monitor workspaces

## Intent

Live Monitor keeps its current flat wall for ordinary, single-task prompting. A
user can opt into a swarm workspace when work needs several agents. A workspace
groups the panels launched for one engineering operation and makes the project
and operation name visible while work is underway or idle.

## Behaviour

- The default **All activity** wall continues to show every live monitor panel.
- The workspace strip appears only once a swarm workspace exists. It offers
  **All activity**, one tab per workspace, and a control to create another
  workspace.
- A workspace has a user-visible operation name, a project path, and an idle
  state. It remains available after its panels finish until the user removes it.
- Starting a swarm creates a named agent session for every worker, launches
  those sessions in the selected project, and records each panel in the
  workspace. A worker declares a role, task and exclusive file/directory
  scope; the launcher rejects overlapping scopes. Existing panels remain
  ungrouped unless deliberately started from a workspace.
- Workspace tabs filter the wall to their panels. The empty slot retains the
  active row's height and starts a panel in that workspace.
- Grouping is local layout metadata. Session launching and worker instructions
  still flow through the existing agent/account and terminal APIs.
- Workers in an operation share the selected project folder. The launcher makes
  that explicit because concurrent edits can conflict; it does not create
  worktrees or branches.
- Every worker receives the shared-folder contract: modify only its assigned
  scope, preserve unrelated changes, never reset/checkout/stash/delete work to
  resolve a conflict, and stop with a clear handoff when it needs a file owned
  by another worker. A coordinator may inspect and integrate, but does not
  rewrite a worker's scope while it is active.
- The former tab-based agent workspace is retired; Live Monitor is the only
  agent-work surface.

## Source locations

- `src/features/agents/hooks/monitor-session-registry.ts` persists workspace
  metadata and each panel's workspace membership.
- `src/features/agents/hooks/use-monitor-panels.ts` launches a worker and
  assigns its session to the active workspace.
- `src/features/agents/components/AgentMonitorGrid.tsx` provides the workspace
  strip, workspace picker, and filtered monitor wall.

## Acceptance criteria

- Existing monitor use remains a flat, ungrouped default.
- A swarm workspace can be created, selected, retained idle, and removed.
- Panels started while a workspace is active appear only in its tab and also in
  All activity.
- Workspace membership and the selected workspace survive app reload.
- Existing panel sizing, reordering, and agent/session functionality keep
  working for the active workspace.
- The Agents route opens directly into Live Monitor and no longer exposes the
  prior tabs-versus-monitor toggle.

## Worker input delivery

The no-op Codex test left both prompts in the editor. A line feed in a
multiline write did not start a turn. For new launches from use-monitor-panels
and approved follow-ups from SwarmBridge, use the existing PTY bridge.
Wait for terminal output on startup, account for output before subscription,
and send multiline text as a single paste when bracketed paste is enabled.
Send Return separately after the paste settles. Cancel pending input on exit
or kill. Do not replay input on mount, restart, or a change of visible panels.
Verify two independent workers with fake PTYs, including slow startup, split
output, cancellation, and exactly one Return per prompt. Running describes
the session lifecycle and does not acknowledge a submitted turn.

Implemented in lib/swarm/swarm-input.ts. Initial input waits 700 ms after
first observed output with a five-second fallback. The helper checks the PTY
backlog and live output for bracketed paste mode, then sends a separate CR
200 ms after writing the text. This also works off screen without a mounted
xterm. Timing is a heuristic. A slow startup, authentication or trust dialog
can still interfere. A PTY write does not confirm Codex accepted a turn.
The fake-terminal tests in tests/features/agents/swarm-input.test.ts cover
delivery and lifecycle. Live verification needs a newly authorized launch.
Never retry an existing draft automatically.

## Manual scope picker

In SwarmLaunchModal, the worker folder picker owns Escape and cancellation
while open. Dismiss it without closing or resetting the launch draft. A
selection changes only the chosen worker. Closing the parent externally must
not leave the picker visible or reopen it next time. Exercise both real
BaseModal portals with synthetic projects and a mocked launch callback.

The parent uses BaseModal's cancellable option and makes its form inert
while picking. Escape, Cancel, backdrop dismissal and selection return focus
to the initiating scope button. A later Escape can dismiss the form. The
picker is gated by the parent's open state and clears its worker on close.
Covered by tests/features/agents/swarm-launch-modal.test.tsx.

## Listing order and workspace membership

The Agents page and SwarmBridge share monitor state. In use-monitor-panels.ts
an older listSessions result must not overwrite a newer registration, restart
or removal. An empty first listing must keep saved grouping until sessions
are discovered, without inventing panels. Retain a restarting panel across
the gap between run IDs. Continue to prune genuinely removed runs and leave
solo panels ungrouped. Exercise the rendered AgentMonitorGrid, both hook
consumers and synthetic bridge events in monitor-grouping.test.tsx.

The shared Jotai store now orders sync requests. Newer syncs, clears, kills
and replacement events invalidate earlier requests. An empty listing with no
rendered panels keeps stored placements for later discovery. After discovery,
fresh listings prune absent sessions except during a declared restart.
Confirmed kills and clears remove saved placements directly. A launch that
finishes after its placement is retired cannot select that run again.
