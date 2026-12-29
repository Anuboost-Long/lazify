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
  agent's token to ask its usage API (they did before accounts); Claude's reads
  each account's own, Codex's only the Default account's, see below.
- Only `src/shared/lib/agents/accounts-store.ts` knows the variable names and
  folder layout. Anything that starts an agent goes through
  `openAgentTerminal`, which resolves the account; do not build the env elsewhere.
- `openAgentTerminal(…, accountId?)`: omitted means the account last chosen in
  the picker. Anything that **replaces** a session (restart) must pass the
  replaced session's account, read with `agentRunAccount(runId)`, never the
  currently chosen one.
- Every agent terminal is tagged `accountId`, so the tag survives a reload.

## Swarm guardrails

- Tools that start an agent resolve the account with `resolveAccount`, which refuses a
  signed-out login before the user is asked. Don't add another account lookup, and don't
  enforce it in `openAgentTerminal`, where users first sign in.
- Logic goes to Claude, UI and animation to Codex (`routingProblem` in `swarm-plan.ts`).
- Codex must start with `--no-daemon` from its first launch; adding it on resume is too
  late. See `docs/features/codex-lead-probe.md`.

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

## Limits per account

`claude-usage-api.ts` reads each Claude account's own 5-hour and weekly
percentages: its Keychain entry is `Claude Code-credentials-` plus the first 8 hex
digits of the SHA-256 of the account's config folder (Default has no suffix),
with `<folder>/.credentials.json` as the file fallback, and each account has its
own cache and back-off. Checked against a real account on macOS.

The same reader takes each model-only weekly limit the account reports
(`limits` entries of kind `weekly_scoped`, e.g. Fable on a Max 20x plan, which
reports no 5-hour window) and the panel draws it as its own bar. Token totals
are also split per model family; each Claude turn keeps its model in the usage
ledger. See "Per-model limits and tokens" in `docs/features/agent-usage-report.md`.

Still Default-only: `codex-usage-api.ts` (Codex's live rate limit).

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
- Voices are in `src/platform/tts.ts`: one plain Kokoro voice (George), played
  untreated, plus voices the user imports from a `voice.json` and a recording
  (cloned through Pocket TTS, Chain requests 38 and 39). No character voice or
  audio effect is built in or shipped; see `docs/features/voice-import.md`. A
  cloned voice is spoken with `reference` and no `voice` number.
- Only the assistant lead can call `assistant_say`. Use it for every result
  and question (280 characters max). `AssistantPill` clears info after
  12 seconds. Questions stay up and focus the input. Lazify also sends a
  system notification when unfocused. The agent picker is under settings.

The assistant's model, account, speech speed, volume and text-reply choices live in
`lib/assistant/assistant-settings.ts` (see "Assistant settings" in `assistant-replies.md`).

Read `ai-assistance-mode.md`, `assistant-orchestrator.md`,
`assistant-app-control.md` and `assistant-replies.md` in `docs/features/`.

These changes haven't been tried live. Run both checks after edits.

- `npm run typecheck`
- `CI=true npx vitest run tests/features/agents tests/platform/agents.test.ts`
