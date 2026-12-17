# Agent accounts in Settings

Source: the user wants to manage Claude and Codex accounts outside the agent
picker, rename them later, and see each account's details and usage per agent.
Builds on [agent-accounts.md](agent-accounts.md) and
[agent-usage-report.md](agent-usage-report.md).

## Behaviour

- Settings has an **Agent accounts** section. It lists Default and every named
  account on one grouped surface, one block per account.
- Each block shows the account name, whether new sessions use it, and per
  agent (Claude, Codex) the signed-in email and plan, then usage (Claude, Codex): tokens today, this week and all time, last
  activity, and the reported limit when the agent gave one.
- Actions per named account: **rename**, **remove**, **use for new sessions**.
  Default can be chosen for new sessions but not renamed or removed.
- Renaming changes the label only. The account id is the config-folder key and
  never changes, so sessions, history and usage keep their owner.
- Names are unique, ignoring case: the swarm server and the picker both
  resolve an account by label or id.
- Removing needs a second click that says what stays on disk: the account's
  folders (sign-in and history) are not deleted. Lazify only stops listing it.
  If it was the account for new sessions, Default takes over. Running sessions
  are untouched.
- A "Folders" disclosure per account shows the config folder each agent uses
  (`CLAUDE_CONFIG_DIR` / `CODEX_HOME`, or the agent's own home for Default).
- The picker (`AccountChoice`) is one row: a field-style button that opens the shared `ContextMenu` (the
  current account marked), plus icon
  buttons to rename the chosen one and add another, with the same name rules.
  Its height does not change with the number of accounts; managing many is
  Settings' job.

## Source locations

- `src/shared/lib/agents/accounts-store.ts`: `renameAgentAccount`
- `src/platform/agents.ts`: `listAccountFolders`, re-exports
- `src/features/agents/components/agent-picker/AccountChoice.tsx`: picker
- `src/features/agents/components/accounts/AccountNameForm.tsx`: shared name form
- `src/features/settings/components/AgentAccountsSection.tsx`, `AccountCard.tsx`,
  `hooks/use-agent-accounts.ts`: the section
- Usage data: `getAgentUsage()` (`AgentUsageSummary.accountId`)

## Dependencies

No new Chain capability. Folder paths come from the accounts store; usage from
the existing report.

## Acceptance criteria

- Renaming keeps the id, the folder and the history; the new name shows in the
  picker, the monitor tab and Settings.
- A name another account already has is refused with a message, not saved.
- Removing never deletes a folder and never touches a running session.
- Usage per account matches the Usage panel for the same account.
- Reading usage can fail or be slow: the section shows a loading and a retry
  state and still lets accounts be renamed or chosen.

## Known limits

- Live limit percentages from the provider still describe Default only
  ([agent-accounts.md](agent-accounts.md)); named accounts show what their own
  transcripts reported.
- The signed-in email and plan are read, never stored or logged. Claude: the
  `oauthAccount` block in its `.claude.json` (no token). Codex records them only
  inside the sign-in token in `auth.json`, so only its `email` and plan claims
  are decoded and the rest of that file is ignored. This replaces the earlier
  "no token is read" rule in [agent-accounts.md](agent-accounts.md) for this
  one purpose, at the user's request.

## What shipped

- `renameAgentAccount` in the accounts store (label only, trimmed, empty and
  unknown ids ignored), re-exported through `platform/agents.ts` and the
  `globalThis.lazify` bridge, with `listAccountFolders` for the folder paths.
- `AccountNameForm` (shared by the picker and Settings): Escape cancels, a name
  another account has is refused with a message.
- `AccountChoice` is now one field-style trigger opening `ContextMenu`, with rename and add icon buttons, replacing
  the pill row. A list of radio rows was tried first and dropped because it grew
  with every account.
- Settings → Agent accounts (`AgentAccountsSection`, `AccountCard`,
  `use-agent-accounts.ts`): per-account usage table, use for new sessions,
  rename, two-step remove, folders disclosure. English, Chinese and Khmer.
- Tests: rename cases in `tests/shared/lib/agents/accounts-store.test.ts`.
- `src/shared/lib/agents/account-identity.ts` (email and plan per agent and
  account), `listAccountDetails` on the bridge (folder and identity), and the
  redesigned block: avatar, name, per-agent rows with email, plan, usage and a
  limit bar. Tests: `tests/shared/lib/agents/account-identity.test.ts`.
- Not yet seen in the running app: the new picker and the Settings section.
