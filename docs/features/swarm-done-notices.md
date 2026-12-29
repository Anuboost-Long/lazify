# Swarm done notices

Status: implemented, tested with synthetic events only. Source: `chronos/docs/lazify-requests/02-worker-done-notice-to-lead.md`.
Settles open decision 1 of `swarm-completion-signals.md`.

## Behaviour

1. **Done notice.** When a worker's completion text is captured, or its session
   ends (`finished`, `failed`, `stopped`), one notice is typed into the lead's
   terminal: worker name, `runId`, `workspaceId`, state (`reported`, `finished`,
   `failed`, `stopped`) and a one-line, truncated quote of its last output.
   Once per assignment: a `swarm_message` follow-up re-arms it. Silent for a
   stop or release the lead asked for itself.
2. **Who gets a push.** Only a launched leader, which has a terminal Lazify can
   type into (`sendWorkerInput`, valid only while the leader is current).
   A caller on the shared token has no session to push into; it uses
   `swarm_wait` with `untilWorkerDone: true` (returns `reason: "worker_done"`) and `swarm_list`.
3. **Quote is untrusted.** The worker's text is labelled as output, one line,
   markers stripped. The notice carries no action.
4. **Lead decides.** `swarm_message` gives more work. `swarm_release` closes the
   panel: now allowed for a worker that reported, finished, failed or stopped;
   refused for one still running. Nothing is deleted, git is untouched. A
   done worker with no follow-up stays idle with its panel open.
5. **Late approval.** If `swarm_start` completes after `LATE_START_MS`, the
   caller's handler has probably timed out, so a launched leader is sent
   "swarm started: workspaceId, workers". The deadline belongs to Chain and is
   not known to the app (assumption). Everyone else uses `swarm_list`.
6. **`swarm_list`.** Swarms the caller started (`swarm.leader === caller`):
   `workspaceId`, `operation`, workers' names, runIds and states.
7. **Never into a draft.** While the user has unsent text in the lead's terminal,
   notices (these, the assistant's agent notices and late approvals) wait in
   order. They are typed 0.4 s after the text is submitted or cleared; there is
   no timeout, because pausing to think is not finishing. The draft is inferred
   from what is typed into the terminal (`src/platform/unsent-text.ts`, masked),
   so text recalled with the up arrow isn't seen, and an edit it can't follow
   (moving the cursor, double Escape) may hold a notice until the next Return.
   A lone key or digits alone stop counting after 3 s, since they answer menus.
   Return right after an `@file` word may only accept the suggestion, so it takes
   a second Return to count as submitted.
   `swarm_message` to workers is not held: its caller is waiting for a reply.

## Source locations

`lib/swarm/lead-notices.ts` (the hold), `lib/swarm/swarm-runs.ts`, `swarm-tools.ts`, `swarm-server.ts`, `swarm-guide.ts`;
tests `tests/features/agents/swarm-notices.test.ts`.
Not covered by a test: a notice to a revoked leader is dropped (`tellLeader` checks `isCurrentLeader`).

## Acceptance

Per the request: A's notice arrives before B's; a reused worker notifies again;
a closed ended worker loses its panel; running worker close is refused;
`swarm_list` shows only own swarms; failed and stopped workers notify.

## Live run (2026-12-17)

A 2-worker swarm from a shared-token caller, against the running Lazify:
workers reported completion independently, `swarm_wait` returned `settled`,
`swarm_release` closed both panels, scratch files were correct.

- A 60 s `swarm_wait` hit "agent-server handler timed out"; 25 s worked. The
  Chain handler deadline is therefore under 60 s, which supports the
  `LATE_START_MS` assumption.
- The running Lazify exposed no `swarm_list` and no `untilWorkerDone`, so it
  predates this change. Those, the push into a launched leader's terminal,
  the late-approval message and release of a failed or stopped worker were
  not exercised live. They need a rebuilt app and a launched leader.
