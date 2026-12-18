# Agent mode test log

## Test 0, 2026-12-17: two-worker swarm, shared-token caller

Project: lazify-chain (dev build). Lead: the resumed dev session, connected to
`lazify-swarm` with `claude mcp add` (shared token, not a promoted lead).
Swarm `agent-mode-test-0`: two Claude workers, scopes
`docs/features/.swarm-test/a.md` and `b.md`, `reportCompletion: true`.

### What worked
- `swarm_start` was approved in the app and both workers started.
- Both workers wrote correct three-line files and touched nothing else.
- `swarm_wait` with `untilWorkerDone` returned `reason: "worker_done"` when B
  reported, then `"settled"` when A did. 25 s waits did not time out.
- **A `[Lazify swarm]` done notice for each worker was typed into the lead's
  terminal**, with worker name, runId, workspaceId, state and a quote. This
  contradicts `swarm-done-notices.md` item 2, which says only a launched leader
  gets the push. Reason not established: this session may be treated as a
  leader, or the push goes to any caller whose terminal Lazify owns.
- `swarm_release` on A returned `released` and `swarm_status` shows
  `state: "released"`, `settled: true`.

### What was wrong
- `completionSummary` is cut mid-sentence ("Wrote a three-line summary (what a",
  "I read the two named docs and wrote a"). Known issue 3 of
  `swarm-completion-signals.md`, still present live.
- `currentStep` is terminal junk ("n 7 20", "❯", "← for agents").
- `swarm_read` for B returned about 2.7 KB of cursor-position and spinner
  fragments around a report of one line ("m nitor-workspace", "kills
  available", "docs/features/.sw rm-test/b.md"). Text inside it is corrupted.
- After release, A's `currentStep` shows `claude --resume <id>`, the shell
  line, so the session had already ended.

- UI after release, as reported by the user: releasing A removed its panel and
  left B in place. B was then released as well (result below).

### Not yet observed
- Whether the emptied workspace tab goes after the last worker is released.
- A failed or stopped worker, and `swarm_message` follow-up.

## Fix round 1, 2026-12-17

Changed `readCapture` and `currentStep` in `lib/swarm/swarm-runs.ts`:
- A completion summary now ends at the next prompt or bullet row (`❯ ⏺ ● •
  ✻ ✶ ✳ ✢`), at 500 characters, or at a blank row that follows a finished
  sentence. Before, any blank row ended it, and the TUI draws a blank row
  between wrapped rows, so summaries stopped after the first row.
- `currentStep` skips prompt glyphs, status hints ("for agents", "esc to
  interrupt", "ctrl+o", the advisor line) and rows with no word of three
  letters, so it reports the last readable row.
- Unit tests added in `tests/features/agents/swarm-signals.test.ts`.

### Live check (test 1, one worker)
Not a valid check yet. The dev server serves the new module, but the running
webview still held the old one: `currentStep` was still "❯" then "← for agents",
and the summary was still cut after 119 characters. Reloading the page loses
the app's in-memory swarm state, so it needs a clean moment. Re-run test 1
after a reload.

### Fixed in round 2: corrupted `swarm_read`
Replaced the string cleaner (`swarm-terminal-text.ts`) with `swarm-screen.ts`:
each worker's output runs through a headless terminal (`@xterm/headless`
6.0.0, pinned), and `run.output` is that screen's text (scrolled rows kept,
visible rows re-read per write, wrapped rows joined, status, frame and repeated
rows dropped). A row the cursor is still on is not treated as finished, which
keeps the "marker line needs its newline" rule. Completion capture now re-finds
the marker line in the screen text instead of tracking stream offsets.
- Limits: the emulator is 120x30, the size workers are opened at. A panel
  resized later can put the agent's absolute cursor moves on other rows.
  It uses xterm's internal `writeSync` (the only way to keep reads in step with
  the data event); the package is pinned so a removal cannot arrive silently.
- Cursors are offsets into the current screen text. Rows that scrolled off are
  stable; the live rows at the end can change between reads.
- Verified by unit tests only. Live check needs a page reload, as above.

### Previously listed as not fixed
`swarm_read` returned corrupted text ("m nitor-workspace", "kills available")
because the TUI repaints single cells with cursor jumps and the cleaner has no
screen model. A real fix renders the stream through a terminal emulator
(`@xterm/headless`) and reads its buffer. That adds a dependency, so it needs
your decision first.

## Test 1, 2026-12-17: one worker, headless-terminal cleaner (swarm `agent-mode-test-d`)

Scope `docs/features/.swarm-test/d.md`, Claude, `reportCompletion: true`.

- `completionSummary` whole, both turns. Fixed.
- `swarm_read` clean: about 2.2 KB, no cursor or spinner fragments. Fixed.
- `currentStep` still wrong after the worker finishes: "feature is, how its agent
  cursor works, and what needs approval." (tail of a wrapped row), then
  "clau.de/web" (footer hint). While working it was right ("⏺ Write(...)").
- `swarm_message` follow-up: approved, delivered, worker appended the line and
  reported again; `untilWorkerDone` returned `settled`.
- `swarm_stop` on a reported worker: state `stopped`, `currentStep` is the
  `claude --resume` shell line.
- `swarm_release` on the stopped worker failed twice ("Check that Lazify is
  open"), with and without `runId`. Worker is still listed. Open.
- This session reconnected only after the MCP server was re-added: the port
  changes when the app restarts.
