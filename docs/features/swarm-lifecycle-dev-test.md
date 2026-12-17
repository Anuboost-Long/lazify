# Swarm lifecycle: isolated dev-app test plan

Status: proposed, not run. Unit tests (`tests/features/agents/swarm-*.test.ts*`) use fake
terminals and cannot show the app behaving this way. This plan is the live check.

## Protect existing sessions and data

- Run a **separate dev instance**, never the installed app: `npm run dev` from a second
  checkout or the same checkout while the installed app stays closed or untouched. The
  generated `.chain/native` keeps the app identifier, so the dev app shares the app's
  data folder and the PTY sessions of the installed app. Before starting, either quit the
  installed app after the user has saved their work, or run the dev app under a
  different data folder if Chain supports one (ask chain-sdk; do not change
  `chain.app.identifier`).
- Do not use the user's agent sessions. Use two **new** Claude sessions started from the
  dev app, a **throwaway project folder** (`git init` in a new scratch directory, no
  remote, a single `notes.txt`), and the user's existing login. No new credentials.
- Before: copy `localStorage` keys `lazify-swarm-*`, the wall layout key, and note
  `~/.claude/projects/` entry count, so nothing else changes.
- Workers get tiny tasks (write one line to `a.txt` / `b.txt`). No network, no git writes.
- Stop condition: if anything unexpected appears (a session not started here), stop and
  do not click Release or Stop on it.

## Steps and expected observations

1. Open Agents > Live Monitor in the dev app. Expect: flat wall, no workspace strip.
2. Start a Claude session A in the scratch folder, send "reply ok". Start a second Claude
   session B in the same folder, send "reply ok". Expect both listed.
3. Swarm access > Lead session: expect **both** A and B offered, since each was started
   by this app with a recorded id. Expect an unrelated, previously running session (if
   any) **not** offered.
4. Choose A, launch with the task "Start two workers, scope a.txt and b.txt, each writes
   one line then reports." Approve the start. Expect: A restarts in place with its
   conversation, a task tab appears with two workers, approval dialog shown once.
5. **Same-agent re-lead**: while A leads, B is untouched. After the swarm settles, choose
   B as the lead too. Expect B restarts resuming B's own conversation (check the
   conversation text in B's panel, not A's).
6. **Auto-close**: when both workers report, wait ~10 s. Expect their panels disappear
   and the task tab disappears. A's lead panel remains. `swarm_summary` still readable.
7. **Reload mid-swarm**: start another two-worker swarm, and when one worker has reported
   and one is still running, reload the dev app window (user-approved, dev app only).
   Expect: the tab and both panels return, the reported worker shows reported, the
   running one running. Let the second finish: both close and the tab goes ~10 s later.
8. **Exit during reload** (race): start a swarm, stop one worker's session with its own
   stop control while the window reloads. Expect: after reload that worker is not shown as
   running; the swarm settles when the other one reports.
9. **Reload after everything ended**: let a swarm finish and close the dev window within
   the 10 s before auto-close, then reopen. Expect the empty task tab to disappear within
   about 30 s once it is older than 10 minutes, and no phantom running worker.
10. **Stop failure** (needs a hung terminal, hard to force): if a worker's stop ever
    errors, expect its panel to stay visible and `swarm_status` to still list it.
11. **Codex**: launch a Codex session. Expect it is **not** offered as a lead to promote
    (unknown id), while "New session" still works.

## Pass criteria

All expectations above hold, the installed app's sessions are unchanged, and only the
scratch folder's files changed. Record screenshots, the swarm_status output, and the
exit codes of `CI=true npm test` and `npm run typecheck` run beforehand.
