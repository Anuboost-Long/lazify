# Agents — feature instructions

Feature doc for accounts: `docs/features/agent-accounts.md`. Read it before
touching anything that starts, restarts or reads an agent session.

## Agent accounts

- An account is a name. Per agent it owns one config folder under
  `<app data>/agent-accounts/<account id>/<agent id>`, passed to the agent as
  `CLAUDE_CONFIG_DIR` (Claude) or `CODEX_HOME` (Codex). **Default** has no folder
  and sets no variable.
- The account code never reads, copies or logs a token. Signing in happens inside
  the agent's own terminal, on its first run under a new account. The usage
  readers `claude-usage-api.ts` and `codex-usage-api.ts` do read the signed-in
  agent's token to ask its usage API (they did before accounts); they only read
  the Default account's, see below.
- Only `src/shared/lib/agents/accounts-store.ts` knows the variable names and
  folder layout. Anything that starts an agent goes through
  `openAgentTerminal`, which resolves the account; do not build the env elsewhere.
- `openAgentTerminal(…, accountId?)`: omitted means the account last chosen in
  the picker. Anything that **replaces** a session (restart) must pass the
  replaced session's account, read with `agentRunAccount(runId)`, never the
  currently chosen one.
- Every agent terminal is tagged `accountId`, so the tag survives a reload.

## Where agent files are read

- Anything that reads an agent's transcripts or stats takes its folders from
  `agentHomes(agentId)` (Default first, then each account). Never build
  `~/.claude` or `~/.codex` paths by hand.
- Token totals, history, the activity watcher and the resume list cover every
  account. A session summary's account is `listAccountSessions(...).accountId`;
  `listAgentSessions` keeps the Electron shape (no account) because its output is
  pinned by a golden fixture, and takes an optional account to filter by.
- Resuming a session starts it under the account that owns the transcript;
  `openAgentTerminal` looks that up when no account is passed.

## Still Default-only

`claude-usage-api.ts` and `codex-usage-api.ts` (the 5-hour and weekly limit
percentages), plus `.claude.json` and the macOS Keychain entry they read. Those
numbers always describe the Default account. Making them follow an account needs
the Keychain service name Claude Code uses for a custom config folder, which is
unverified, and per-account caching of the last answer.

The activity watcher watches the accounts that exist when the app starts; an
account added later is picked up on the next launch.

## Checks

- `npm run typecheck`
- `CI=true npx vitest run tests/shared/lib/agents/accounts-store.test.ts`

## AI assistant

- `leadLaunch(agentId, true)` sets `Leader.assistant`. `use-monitor-panels.ts`
  hides the lead in Live Monitor until it exits. If the account hasn't
  trusted the folder, Claude's trust prompt stops the hidden start. Answer
  it in the panel when it reappears.
- `requestAssistantApproval` in `swarm-approval.ts` auto-approves
  `agent_start`, `agent_send` and `task_send` for the assistant. `swarm_*`
  and `app_*` actions keep their usual approval prompts. Claude launches
  with `--allowedTools mcp__lazify-swarm`. No equivalent is wired for Codex.
- The safety rules live only in the prompt in `lib/assistant/assistant-brief.ts`.
  Code doesn't enforce the ban on destructive commands or the instruction
  to wait for an explicit yes before important or hard-to-undo actions.
- Only the assistant lead can call `assistant_say`. Use it for every result
  and question (280 characters max). `AssistantPill` clears info after
  12 seconds. Questions stay up and focus the input. Lazify also sends a
  system notification when unfocused. The agent picker is under settings.

Read `ai-assistance-mode.md`, `assistant-orchestrator.md`,
`assistant-app-control.md` and `assistant-replies.md` in `docs/features/`.

These changes haven't been tried live. Run both checks after edits.

- `npm run typecheck`
- `CI=true npx vitest run tests/features/agents tests/platform/agents.test.ts`
