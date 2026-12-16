# Swarm completion signals

Status: proposed. Side quest of AI assistance mode (`ai-assistance-mode.md`).
Nothing is implemented.

## Why

A lead that starts workers has to find out they are done and what they need.
Today it polls, and what it reads is hard to use. Observed in the first voice
swarm:

- The three workers settled in about a minute. The lead learned it only on its
  next poll, minutes later. Nothing told it.
- `swarm_read` returned about 24 KB per worker, almost all spinner redraws and
  repeated wrapped lines. The worker's actual report was a few hundred
  characters at the end.
- `completionSummary` came back as "Wrote", "Created", "Created src/platform/
  speech.ts": the first terminal line of the completion text, cut where the
  terminal wrapped it, not where the worker's sentence ended.
- A worker that needs a file outside its scope can only say so in free text.
- After reporting, the three workers stayed `running`, idle at their prompt.
  The lead can reuse one with a follow-up, but has no way to remove one: only
  `swarm_stop`, which ends the session and leaves the panel to the
  session-killed handler. A lead that has finished with a worker cannot clear
  it.

## Changes

1. **`swarm_wait`** (new tool, any caller). Blocks until the swarm settles, a
   worker is blocked, or `timeoutSeconds` (default 30, max 60) passes. Returns
   the same shape as `swarm_status` plus `reason: "settled" | "blocked" |
   "timeout"`. Needs no new channel, so it also serves callers that are not
   launched leaders.
2. **Cleaner output.** Collapse spinner and status redraws and repeated
   wrapped lines in `SwarmTerminalText`, so `swarm_read` pages are the
   transcript, not the screen. Cursors stay byte offsets into what is kept.
3. **Whole completion text.** Capture the completion line across terminal
   wraps and up to the first blank line or 500 characters. It becomes
   `completionSummary`.
4. **Blocked marker.** Workers print `LAZIFY-SWARM-BLOCKED <code> <what is
   needed and why>`, built like the completion marker (same private code, same
   detection). `swarm_status` and `swarm_wait` show `blocked: { need }` and
   the swarm is not `settled` while a worker is blocked. A later completion or
   a lead message clears it.

5. **Release or reuse finished workers.** A worker that reported completion
   stays in the swarm, idle, until the lead decides. The lead has two moves:
   - **Reuse:** send it a follow-up with `swarm_message`. This exists today and
     needs no change. It clears the old report and the worker is live again.
   - **Release:** new `swarm_release` tool (one worker, or all that have
     reported). It removes the worker's panel from Live Monitor the way the
     panel's own Clear does (`removePanel`, then stop) and the worker shows as
     `released` in `swarm_status`. It refuses a worker that has not reported
     completion, so work is never cut off.

   When the last panel of a swarm-made workspace goes (released, stopped or
   cleared), its tab goes too (`removePanel` in `use-monitor-panels.ts`). Tabs
   made with "New task" (`kind: "task"`) stay, and nothing is removed while the
   swarm is still starting its workers. Before this, every swarm left an empty
   tab behind.

   Lazify never releases or reassigns on its own, and the swarm limit keeps
   counting idle workers, since reuse makes them live again. `swarm_status`
   marks a worker that reported and is idle as `reusable`, so the lead sees both
   options. `swarm_stop` stays for ending a session that has not reported.

Not in this change: waking a lead that is not a launched leader. A launched
leader could be told through `sendWorkerInput` when its swarm settles; decide
that separately because it types into a terminal (open decision 1).

## Shared interface (fixed before work is split)

```ts
// swarm-runs.ts
export const BLOCKED_MARKER = "LAZIFY-SWARM-BLOCKED";
export const blockedRequest: (code: string) => string;   // paragraph appended to a worker's instruction
export type WorkerBlock = { need: string };
// Run gains: blocked: WorkerBlock | null  (cleared by completion or replacement)
// workerReport gains: blocked?: WorkerBlock
// swarmReport: settled is false while any worker is blocked
export const reusable: (run: Run) => boolean;   // reported completion, live, not stopping
export function waitForChange(workspaceId: string, timeoutMs: number): Promise<"settled" | "blocked" | "timeout">;
```

```ts
// swarm-tools.ts, SwarmHost gains:
release: (runId: string) => Promise<void>;   // remove the panel, then stop the session (SwarmBridge.tsx supplies it)
// swarm-runs.ts: WorkerState gains "released"; markReleased(run) ends the run as released
```

`swarm-tools.ts` adds the `swarm_wait` and `swarm_release` tools and appends `blockedRequest` where
it appends the completion request. `swarm-terminal-text.ts` only changes what
`push` returns.

## Source locations

- `src/features/agents/lib/swarm/swarm-runs.ts`
- `src/features/agents/lib/swarm/swarm-terminal-text.ts`
- `src/features/agents/lib/swarm/swarm-tools.ts`
- `src/features/agents/components/swarm/SwarmBridge.tsx` (host `release`: remove panel, then stop; reuse `clear` from `use-monitor-panels.ts`)
- `tests/features/agents/swarm-completion.test.ts`, `swarm-mcp.test.ts`

## Acceptance criteria

1. `swarm_wait` returns within a second of the last worker reporting, and with
   `timeout` when nothing changes. It never blocks past 60 s.
2. A recorded redraw-heavy transcript from the voice swarm reads at under a
   tenth of its raw size and still contains the report.
3. A completion line wrapped across three terminal lines yields one whole
   `completionSummary`.
4. A blocked worker shows `blocked.need`, keeps the swarm unsettled, and a
   later completion clears it. A forged marker without the private code does
   nothing.
5. A worker that reported shows `reusable`. A `swarm_message` follow-up makes
   it live again. `swarm_release` removes its panel and shows `released`, and
   refuses a worker that has not reported. Nothing is released or reassigned
   without the lead's call.
6. Existing swarm tests pass unchanged. Approvals, scopes and leader rules are
   untouched.

## Open decisions

1. Push a notice into a launched leader's terminal when its swarm settles.
2. Whether `swarm_wait` should also return when a worker goes `waiting` for
   input.
3. Whether the lead should be able to release a worker that has not reported
   (today: no, use `swarm_stop`).
