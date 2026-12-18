# Swarm: where we are, for the next lead session

Written 2026-12-18 so a fresh lead can continue without the earlier conversation.

## First task

Run a Codex swarm on the **ccpg** account (never Default; infinity is the other allowed account).
`swarm_start` now takes `account` (id or name from the account picker). Check the tool
schema lists `account` before using it; if it does not, stop and tell the user. An old
server ignores unknown arguments and would silently use the picker's account.

Use new files only inside `docs/features/.swarm-test/` (existing a.md, b.md, c.md, d.md,
claude-*.md, rerun-*.md stay untouched). Suggested: two Codex workers, scopes
`docs/features/.swarm-test/codex-a.md` and `codex-b.md`, each writes one line then reports.
`reportCompletion: true`. Do not release the workers yourself: the app closes them about
10 seconds after the swarm settles, and that is one of the things being checked.

## What was verified in the real app

- Two Claude workers wrote their files, reported, and were auto-released about 10 s after
  the swarm settled (state `released`, lead did not release).
- Not seen by the lead: whether the task tab disappeared from the Live Monitor strip.

## Verified live (2026-12-18, dev app)

- Two Codex workers ran on **ccgp** through `swarm_start` with `account: "ccgp"`, wrote their files
  (`codex-a.md`, `codex-b.md`), reported completion, and were auto-released about 10 s after the
  swarm settled. A Codex process under the ccgp account folder was seen.
- Bug found on the way: the server's host wrapper in `swarm-server.ts` dropped `accounts`, so the
  tools always said "No named accounts are set up". Fixed, with `tests/features/agents/swarm-server-accounts.test.ts`.
- Check which app you lead from: the installed `/Applications/Lazify.app` can be an older build than
  the `chain dev` window. Both share one data folder.

## Not yet verified live

- Reload mid-swarm, and re-leading a second same-agent Claude session
  (plan: `docs/features/swarm-lifecycle-dev-test.md`).
- Codex cannot be re-led: no exact run-to-transcript id (`docs/chain-sdk-requests/33-...`).

## Rules that bind the work

- Chain SDK only through `src/platform/`; never edit `../chain-sdk` except what the user asks.
- No commits, deploys or access changes without being asked. Do not touch existing sessions.
- Unit tests prove nothing about the live app: report what was and was not seen.
- After this, the next goal is AI assistance mode (`docs/features/ai-assistance-mode.md`).
