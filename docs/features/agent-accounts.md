# Agent accounts

Source: the user wants to switch between several Claude and Codex accounts
without `/logout` and `/login`, and to pick the account when starting an agent
session.

Decision: an account is an **isolated config folder** per agent. Lazify never
copies, swaps or reads tokens. Choosing an account only changes the environment
the agent's terminal is started with.

## Behaviour

- An account has a name and, per agent, a config folder:
  - Claude Code: `CLAUDE_CONFIG_DIR=<folder>`
  - Codex: `CODEX_HOME=<folder>`
- The built-in **Default** account has no folder and sets no variable, so it is
  the agent's own `~/.claude` / `~/.codex`. Existing users change nothing.
- The agent picker (`AgentPickerModal`) shows an account choice for the agent
  being started. It defaults to the account last used for that agent.
- Adding an account is just naming it. Its folders are created on first use, and
  the agent asks for sign-in in its own terminal on its first run under that
  account, so Lazify needs no separate login flow. Showing the signed-in email
  is a later step.
- A switch applies to sessions started afterwards. Running sessions keep the
  account they started with, and the tab shows which one that is.
- Restarting a session (`restart-agent-session.ts`) and resuming one keep the
  account of the session being replaced.
- Accounts are stored in the Lazify store, next to the other app settings.

## Known limits

- Each account has its own history, settings and `CLAUDE.md`.
- Limit percentages (5-hour and weekly, from `claude-usage-api.ts` and
  `codex-usage-api.ts`) always describe the Default account.
- The activity watcher picks up an account added after launch on the next launch.
- On macOS Claude Code keeps its login in the Keychain, keyed to the config
  folder. Isolated folders should work with that; verify it with a real second
  sign-in.

## Source locations

- `src/platform/agents.ts`: `openAgentTerminal` builds the session `env`
- `src/platform/terminal.ts`: `startPty` already accepts `env`
- `src/features/agents/components/agent-picker/AgentPickerModal.tsx`: picker
- `src/features/agents/hooks/restart-agent-session.ts`: must carry the account
- `src/shared/lib/agents/`: readers listed under Known limits

## Dependencies

- Environment on a terminal: already there (`startPty` `env`, request 03/04).
- Reading an account's folder for email and usage: the folders must be readable
  by Lazify. Check whether `chain.readOnlyFolders` can hold a folder Lazify
  creates at runtime, or whether this needs an app-owned folder (request 06).
  If neither works, write `docs/chain-sdk-requests/<n>-read-agent-account-folders.md`.

## Acceptance criteria

- Starting Claude and Codex under two different accounts at once, each
  terminal reports its own account.
- Default account behaves exactly as before.
- Switching never touches a running session.
- Account code reads, copies and logs no token. (The existing usage-limit
  readers do read the Default account's token, as before.)
- Token totals, resume and activity cover every account.

## What shipped

Step 1 (starting sessions under an account):

- `src/shared/lib/agents/accounts-store.ts`: accounts and the last-chosen one in
  `<app data>/agent-accounts.json`; `accountEnvFor` builds the variable and
  creates the folder.
- `openAgentTerminal` takes an optional `accountId`, adds the variable to the
  session env and tags the terminal `accountId`. `agentRunAccount(runId)` reads
  the tag back.
- `restart-agent-session.ts` restarts under the replaced session's account.
- Picker: `agent-picker/AccountChoice.tsx` (account chips plus "Add account")
  above the agent list, in all three languages.
- Tests: `tests/shared/lib/agents/accounts-store.test.ts`.
- Feature rules for agents: `src/features/agents/AGENTS.md`.

Step 3 (reading every account's files):

- `agentHomes(agentId)` lists Default's folder and one per account. Token
  scanning (`usage/scan.ts`), Claude's stats report (`usage/day-store.ts`), the
  activity watcher and session listing (`agent-sessions.ts`) read from all of
  them; `listAccountSessions` also reports each session's account.
- Resuming a session, and restarting one, start under the account that owns the
  transcript.
- Tests: `accounts-store.test.ts` (`agentHomes`), `day-store.test.ts` (reports
  add up across accounts); the Electron golden for sessions is unchanged.

Not yet: showing the account on a running tab and in the resume list, removing
an account in the UI, the signed-in email, and per-account limit percentages.
Unverified: macOS Keychain behaviour with a custom Claude config folder, and
that a real second Claude/Codex sign-in works end to end.
