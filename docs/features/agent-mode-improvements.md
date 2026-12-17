# Agent mode: why it falls short and what to change

Status: research and plan. Nothing here is implemented. Evidence comes from the
feature docs, the first voice swarm, the 2026-12-17 live run, and a read of
`lib/swarm`. The live run for this plan is logged in `agent-mode-test-log.md`.

## What goes wrong today

1. **The lead and workers talk through a terminal, not a channel.** Tasks go in
   as pasted text plus a Return after a timing guess (700 ms after first
   output, 5 s fallback, 200 ms before Return). Results come back by scraping
   the screen for a marker line. A trust dialog, slow start or wrapped line
   silently breaks it, and a PTY write never confirms the CLI accepted a turn.
2. **"Done" depends on the model obeying a print instruction** and on the TUI
   drawing the marker with an accepted glyph (`⏺ ● •`). Any other glyph leaves a
   worker `pending` forever. Never confirmed with real agents.
3. **Output is noisy.** The first voice swarm returned about 24 KB per worker
   for a report of a few hundred characters. Cleaning exists
   (`swarm-screen.ts`, a headless terminal) but is not proven on real sessions.
4. **Waiting is awkward.** Chain's handler deadline is under 60 s, so
   `swarm_wait` needs short calls (25 s worked, 60 s timed out). The lead still
   has to loop.
5. **Workers share one folder.** Scopes are a promise, not isolation. Two
   workers touching the same file, or a failed worker, leaves the tree in an
   unknown state with no per-worker diff or undo.
6. **Approval fatigue.** Every start and every message needs a click. Fine for
   safety, hard to live with when a lead sends a dozen follow-ups.
7. **A lead loses its own tools.** `--strict-mcp-config` removes the user's
   other MCP servers. Using an existing session as the lead makes this worse: a
   session that had its tools loses them on promotion.
8. **Setup is long.** Turn on access, pick lead, folder, task, approve, then
   wait. The assistant card shortens this but starts a different agent.
9. **Most of it is unverified live.** Push notices into a launched leader, late
   approval, release of a failed worker, `untilWorkerDone`, promote-in-place,
   real microphone: all tested with fakes only.

## Plan, in order

### 0. Measure before building
Run the same small task through a launched lead and record, per step: time to
first worker output, whether the task text was accepted, time from worker done
to lead aware, bytes the lead read, number of approval clicks, and what broke.
Put results in `agent-mode-test-log.md`. Every later item must move one of those
numbers.

### 1. Make delivery confirmable (fixes 1, 2)
- After typing a task, wait for evidence the CLI started a turn (output change
  or an `waiting` to `running` flip) and retry the Return once, never the text.
  If there is no evidence, mark the worker `not_started` instead of `running`.
- Detect the trust/login dialog and report it as `blocked` with the reason.
- Accept any non-alphanumeric prefix before the completion marker, and match the
  marker on the unwrapped text.
- Test against recorded real Claude and Codex screens, not synthetic strings.

### 2. Give the lead structured results (fixes 3, 4)
- Workers write a short report file in a per-swarm scratch folder
  (`.lazify/swarm/<workspaceId>/<worker>.md`) as their last step; the lead gets
  that text from a new `swarm_report` call instead of reading the terminal.
  Keep `swarm_read` for debugging.
- Make `swarm_wait` return within 25 s by design and say `more: true`, so a lead
  that loops does so cheaply.

### 3. Safer parallel work (fixes 5)
- Optional git worktree per worker when the project is a git repo, with the
  diff shown at settle. Falls back to today's shared folder with a visible
  "shared folder" label. This needs a Chain capability check first; if none
  exists, write `docs/chain-sdk-requests/<request>.md` and stop there.

### 4. Fewer clicks, same safety (fixes 6)
- Approve a swarm once as a plan; the follow-ups to the workers it started are
  covered by that approval for that workspace only, and shown in the activity
  list. Messages to anything else still ask.

### 5. Keep the lead's tools (fixes 7, 8)
- Replace strict MCP config with an additive one if Claude and Codex allow it.
  If not, say on the picker which servers the session will lose, by name.
- One flow: "Lead this session" from the panel menu, with the task field in the
  same dialog.

### 6. Verify live, then update the docs
Each item ends with a live run in a disposable project and a line in the
feature doc saying what was and was not exercised.

## Acceptance
- A task typed into a worker is either accepted or reported as not started within
  10 s.
- Worker done to lead aware: under 5 s with a launched lead.
- A lead reads under 2 KB per worker for a normal report.
- No worker is stuck `pending` because of a glyph.
- Promoting a session tells the user what it will lose before it restarts.
