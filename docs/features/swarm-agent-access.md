# Swarm agent access (lazify-swarm MCP server)

Source request: `chronos/docs/lazify-requests/01-swarm-agent-access.md`.

## Intent

A coding agent in another project can start a swarm in Live Monitor, follow its
workers and read what they produced, without a person using the launcher. The
user stays in control: the server is off by default, every start or message is
approved in the Lazify window, and the agent can only do what the launcher and
monitor already do.

## Behaviour

- A second local MCP server, `lazify-swarm`, separate from Code Atlas's. It
  answers `/swarm-mcp` on the app's one local server (loopback only), behind a
  fresh random token per start. The token is a bearer header (or `?token=`) and
  stops working when the server stops.
- Started and stopped from **Swarm access** on the Agents page. It is off after
  every app launch.
- Tools (flat, few):
  `swarm_projects`, `swarm_agents`, `swarm_start`, `swarm_status`, `swarm_read`,
  `swarm_message`, `swarm_stop`. Schemas are in `swarm-tools.ts` and returned
  by `tools/list`.
- `swarm_start` and `swarm_message` wait for the user to approve in a dialog
  that shows project, operation, objective, agent and each worker's scope (or
  the message and its worker). The call returns `approved` / `declined` /
  timed-out (2 minutes). **Allow without asking** is a per-project switch, off
  by default, shown in the Swarm access panel.
- Validation is shared with the launcher modal (`swarm-plan.ts`): project must
  be a synced project, 1–6 workers, non-empty names and scopes, no overlapping
  scopes. At most 2 swarms started through the server may have live workers.
- Launch is the same function the **Launch swarm** button uses
  (`launchSwarm`): same workspace, same session titles, same instruction text.
- Only swarms started through the server can be read, messaged or stopped by
  it. Nothing else on the machine is reachable.
- Two separate questions per worker in `swarm_status`:
  - `state` is the **session**: `running`, `waiting` (idle, asking for input),
    `finished` (exited cleanly), `failed` (non-zero exit), `stopped`.
  - `completion` is the **task**: `reported` (the worker printed its explicit
    completion line), `pending` (asked, not yet), `not_requested`.
  - Idle, waiting, exit or the word DONE never mean completion. `settled` is
    true when every worker has reported or its session ended.
- Every call is listed in the panel (time, tool, outcome, project), newest
  first. The token never appears in the log.
- The lead agent gets guidance on how to split work from the server's
  `initialize` instructions and from the `swarm_lead_guide` MCP prompt.

## Source locations

- `src/features/agents/lib/swarm/` — `swarm-plan.ts` (validation, instruction,
  launch), `swarm-runs.ts` (output buffer and status), `swarm-approval.ts`,
  `swarm-tools.ts`, `swarm-mcp.ts`, `swarm-server.ts`, `swarm-guide.ts`.
- `src/features/agents/components/swarm/` — `SwarmAccess.tsx`,
  `SwarmBridge.tsx` (mounted by `AppShell`, so approvals show on any page).
- `src/platform/agent-server.ts` — takes a path so two MCP servers can share
  the local server.

## Dependencies

Only `@chain/sdk` through `src/platform/agent-server.ts` (already used by Code
Atlas). No new Chain capability is needed.

## Acceptance criteria

See the request. Automated coverage is in `tests/features/agents/swarm-*.test.ts`.
Items that need a real Claude Code session and the user's approval are listed
under "Not verified" below.

## Task completion

No agent we launch (Claude Code, Codex) emits a "task complete" event. The
nearest hook, Claude Code's Stop hook, fires whenever the agent stops to wait,
which is the same as idle. So the only explicit signal is one the worker prints.

- `swarm_start` takes an optional `account`: the id or name of a login from the
  account picker. Every worker then runs under it (`openAgentTerminal`'s account),
  the approval dialog names it, and an unknown name is refused with the available
  ones. Omitted, the workers use the account last chosen in the picker, as before.
  Written and tested with fake terminals; not yet exercised in a rebuilt app.
- `swarm_start` takes `reportCompletion` (default **false**, so the instruction
  is byte-identical to a hand-started swarm). When true, each worker's
  instruction gets one extra paragraph and a private random 16-hex code:
  print `LAZIFY-SWARM-DONE <code> <one-sentence summary>` once, when done. The
  approval dialog says workers will be asked this. The lead guide tells the
  lead agent to set it.
- A line counts only if it is a whole line of its own, ended by a newline or a terminal row transition, at
  line start (after spaces or the agent's own bullet glyph), with this worker's
  code. Not counted: a quote (`>`), list dash, code span, mid-sentence mention,
  the marker without the code, another worker's code, a line still being
  written. The instruction as echoed back contains the marker and the code
  only in separate words, never as that line.
- Output is read across chunk boundaries: a line split mid-code, mid-escape
  sequence or between CR and LF is assembled before it is judged.
- `swarm_message` refuses text containing `LAZIFY-SWARM-DONE`, so a lead's own
  message, echoed by the terminal, can't complete a task.

### Limits that remain (reported, not hidden)

- **Source attribution is impossible.** The terminal is one stream. Lazify
  can't tell the worker's own statement from an agent printing the line as an
  example at line start, a tool's output (`cat` of a file containing it), or a
  second worker that went out of its way to learn the code (it is in the
  worker's instruction and in that agent's own transcript files under the
  user's home). The code stops accidental and unrelated matches, not a worker
  that deliberately or mistakenly prints its own line.
- A completion line is therefore a **claim**, not proof. A verification worker
  or the lead reading `swarm_read` is the check; the guide says so.
- An agent that never prints the line stays `pending` forever. The lead should
  read a long-`waiting` + `pending` worker: it may be asking a question.
- Alternative if a stronger signal is ever needed: a per-worker `swarm_done`
  tool on a worker-scoped token, handed to workers through launch extras. That
  gives attribution by token, but hands every worker a credential to the server
  and changes how workers are launched, so it is not built; it needs the
  user's decision.

## Token scope and lifetime

- One token per **Start swarm access**: 24 bytes from `crypto.getRandomValues`
  (48 hex characters). Kept in memory only. Not written to storage, not logged,
  not in the call log, not shown in the panel (masked); only the copied command
  holds it.
- It authorises `/swarm-mcp` on this machine's loopback (127.0.0.1) only, as
  `Authorization: Bearer …` (or `?token=`). It is separate from Code Atlas's
  token and the lint bridge's.
- With it a caller can: list synced projects and available agents; ask to start
  a swarm or send a message (each waits for your approval, except in projects
  you switched on "Allow without asking"); read, status and stop only swarms
  started through this server. It cannot run shell commands, touch files or git
  except through the agents you approve, or reach sessions the launcher started.
- It ends when you press **Stop swarm access**, quit or reload Lazify. The next
  start makes a different token. Stopping also declines any approval still
  waiting and forgets tracked swarms (sessions already started keep running in
  Live Monitor).
- Where the copied command leaves it: your clipboard; the other terminal's
  shell history if you paste it there; and while the Claude Code session lives,
  its argument list (visible to your own user's `ps`). The "keep it registered"
  command also saves it in your Claude Code config, where it stays (dead after
  stop) until `claude mcp remove lazify-swarm`.

## Live test (you run these; nothing here starts or registers anything)

`claude --mcp-config` takes JSON strings or files and `--strict-mcp-config`
ignores every other MCP server, so no registration is needed (confirmed from
`claude --help`, v2.1.267). Whether `${VAR}` expands inside that JSON was not
verified, so the command embeds the token directly.

1. Have a scratch folder that is a git repo with `src/` and `tests/`, synced in
   Lazify (e.g. `mkdir -p ~/scratch/swarm-demo/{src,tests} && cd ~/scratch/swarm-demo && git init`,
   add a file in each, sync it in Lazify).
2. Lazify → Agents → **Swarm access** → **Start swarm access**. Switch "Allow
   without asking" **off** for the project.
3. Copy **Try it in one session** (the panel masks the token; Copy has it).
4. In a different folder (e.g. `chronos`), paste it. That opens Claude Code with
   only `lazify-swarm`. Confirm with `/mcp`.
5. Give it: *"Use the lazify-swarm tools. List projects and agents. Start a
   swarm named 'hello' in swarm-demo with agent claude, reportCompletion true,
   two workers: Implementation (scope src) and Verification (scope tests). Each
   lists the files in its scope and writes a one-line summary. Then poll
   swarm_status until settled and read each worker's output."*
6. In Lazify an approval dialog appears: check project, operation, objective,
   agent, both scopes and the completion note. **Approve** once.
7. Check: a new workspace tab with two panels in Live Monitor; the lead polls;
   each worker prints its completion line; `completion` goes `reported`,
   `settled` true; the lead's `swarm_read` shows each summary.
8. Negative checks: ask for a second start and **Decline** (lead is told
   nothing started); ask for overlapping scopes (refused, no dialog); ask for
   7 workers (refused). Wrong token: from a terminal,
   `curl -s -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:<port>/swarm-mcp -H 'Authorization: Bearer wrong' -d '{}'`
   should print `401` (the port is in the panel's address).
9. Ask the lead to `swarm_stop` one worker; check the panel stops, files stay.
10. Press **Stop swarm access**; ask the lead to call any tool again: it must
    fail. Exit the Claude Code session. Nothing to unregister.
11. Copy the panel's activity list (times, tools, outcomes) as evidence; it has
    no token.

## What shipped

- Server, tools, approval, limits, audit log and Swarm access panel as above.
  Launcher button and server share `planProblem`/`scopeProblem`, `launchSwarm`
  and `workerInstruction` in `swarm-plan.ts`; `useMonitorPanels().start` now
  returns the new run id (or null).
- `startAgentServer`/`stopAgentServer` take a path (default `/mcp`) so this
  server answers `/swarm-mcp` beside Code Atlas's `/mcp`.
- Explicit task completion (`reportCompletion`, `completion`, `settled`).
- Tests (`tests/features/agents/`): `swarm-plan.test.ts`, `swarm-mcp.test.ts`
  (a simulated lead agent drives every tool over JSON-RPC against a fake host),
  `swarm-completion.test.ts` (echoed prompt, quoted/example markers, split
  chunks, other workers' markers, idle/exit/DONE, lead-message echo).

## Not verified

- The real run above, with a real Claude Code session and real workers.
- That real agents print the completion line when asked, and how their TUI
  renders it (bullet glyph, wrapping). The accepted prefix is spaces plus
  `⏺ ● •`; another glyph would leave a worker `pending`.
- That `waiting`/exit events from real sessions match the fake events used.
- The approval dialog and panel were type-checked, not looked at.
- Behaviour of the stopped route is the shared local server's (not checked).
- `--mcp-config` with `${VAR}` expansion or a `/dev/fd` path.
- Reload: workspaces persist through the monitor layout; the server's own
  tracking is memory-only (the server is off after reload anyway).

## Opt-in lead (any wired agent)

The user picks the agent in Swarm access; `leadLaunch(agentId)` builds a
single-use launch for it. Wiring per agent, token always in the environment as
LAZIFY_SWARM_TOKEN, never in arguments: Codex gets `-c mcp_servers.lazify-swarm.*`
options; Claude gets `--strict-mcp-config --mcp-config` with an Authorization
header of `Bearer ${LAZIFY_SWARM_TOKEN}`, which Claude expands from the
environment (checked: a stub server received the expanded value). Strict config
means a Claude lead sees only this server, not the user's other MCP servers. An
agent without an entry in LEAD_WIRING is not offered. The copy-paste commands for
agents started elsewhere stay, collapsed, under "Connect an agent from another
terminal". The Codex section below is the original, Codex-specific record.

## Opt-in Codex lead

Requirement for the dev test: choose one synced working directory in SwarmAccess
and start a new Codex lead in Live Monitor with the active account. Pass a
single-use launch option through use-monitor-panels and openAgentTerminal to
Chain terminal.start. Only the server address and environment variable name
belong in MCP arguments. Never register global launch extras or persist the
option in monitor state. Ordinary starts, workers, resumes and restarts receive
no Swarm option. Stop must revoke pending options even across a same-port
restart. Verify at the fake Chain terminal boundary with synthetic tokens.

### Implemented handoff and limits

The panel passes a one-use function from swarm-server.ts through the monitor
and the typed Lazify bridge. src/platform/terminal.ts calls it after terminal
setup and immediately before Chain dispatch. A stop clears the active grant
before unregistering the route. A launch already sent to Chain can still open
a terminal with an expired token. A replacement access lifetime requires a
fresh opt-in. Each new explicit Codex launch receives a distinct temporary
bearer scoped to the existing access lifetime. Its capability is bound only
after the returned terminal is uniquely identified. Shared-access clients
cannot claim these workspaces. See swarm-leadership.md. Choosing a folder sets the working directory and does not limit the
set of synced projects visible through MCP.

Codex receives LAZIFY_SWARM_TOKEN only in its process environment. Its
per-process -c overrides set mcp_servers.lazify-swarm.url to the loopback
/swarm-mcp address and bearer_token_env_var to the variable name. They also
set shell_environment_policy.ignore_default_excludes=false to filter
secret-named variables from command environments and features.shell_snapshot=false
to disable environment snapshots. This can filter other KEY, SECRET and TOKEN
variables that tools expect. See the [Codex configuration reference](https://developers.openai.com/codex/config-reference/).

The app does not type the token into a terminal, put it in argv, save it in
layout, logs or history, or write Codex config. Normal Codex transcript
settings still apply. The existing Claude copy buttons explicitly construct
credential-bearing text only on Copy and have the separate risks above.

Use only a trusted Codex installation, account, project, hooks and extensions.
The app, Chain IPC and Codex handle the value in memory. Shell filtering
does not isolate every descendant. Wrappers, hooks, other MCP subprocesses,
debuggers, privileged or same-user process inspection and crash dumps may
expose it. Never dump the environment or enable verbose request logging.
Stopping invalidates the token but cannot erase existing process environments.
Close old leads too. Independent MCP configuration is outside this handoff.

### Live Codex check (pending)

1. Use a trusted synced scratch project named swarm-demo containing src/ and
   tests/ with a harmless file each. Select a signed-in Codex account. Use a
   clean account with no separately registered lazify-swarm server.
2. Agents → Swarm access → Start swarm access. Leave Allow without asking
   off for every project. Ignore both Claude copy actions.
3. Start an ordinary Codex panel and check /mcp for absence of lazify-swarm.
   In Swarm access choose swarm-demo under Codex lead working folder and click
   Launch Codex lead. Check /mcp for lazify-swarm in the new panel. Ask it
   to call swarm_projects and swarm_agents only. Confirm both in Activity.
4. Ask the lead to call swarm_start for project swarm-demo, operation hello,
   agentId codex, reportCompletion true, objective "List filenames in your
   own scope and summarize in one sentence. Do not edit files." Use workers
   Implementation (src) and Verification (tests). Ask it to poll swarm_status
   until settled and use swarm_read for both summaries. Check the dialog
   and choose Approve and start. Verify two panels and both completion claims.
5. Stop swarm access and retry swarm_projects in the old lead. Expect failure.
   Start access again and verify the old lead still fails. Restarting or
   resuming a panel normally must not grant access. Launch a fresh lead via
   the button and verify swarm_projects succeeds. Stop access and close test
   panels. Stopping access alone leaves existing sessions running.

tests/features/agents/swarm-lead.test.tsx exercises the panel and monitor
with a fake bridge. tests/platform/agents.test.ts uses a fake terminal, fake
route and deterministic bytes for handoff, isolation and revocation. Neither
test verifies the installed Codex runtime's handling of child processes.

## Codex completion redraws

The no-op test showed two visible completion lines while swarm_status stayed
pending. The previous reader discarded cursor movement, which can erase both
word gaps and row boundaries. swarm-screen.ts (a headless terminal emulator) now decodes these per
worker across chunks for swarm-runs.ts. A change of row or newline completes
a row. Styling, horizontal movement and the end of a synchronized update
alone do not. Detection keeps incomplete rows separate from swarm_read's
rolling buffer so a quote cannot become a match when its prefix scrolls out.

swarm-completion.test.ts checks synthetic Codex redraws against xterm, every
two-chunk split and interleaved workers through swarm_status. The matcher
still needs the exact marker and worker code on one row. The decoder does
not emulate arbitrary in-place edits or reassemble a marker wrapped across
physical rows. A wrapped summary can be shortened. No new SDK capability.

Live verification remains pending. In a future authorized no-op run with
reportCompletion enabled, verify both workers report their own summaries and
settled becomes true while both sessions remain open. Do not reload during
the check. Stopped access discards the previous tracking data.

## Accounts and routing (2026-12-23)

- `swarm_accounts` lists each account, Default included, whether it is the chosen one,
  and per agent `signed_in`, `signed_out` or `unknown`. No email or token is returned.
- `swarm_start`, `agent_start`, `task_send` and `agent_handoff` resolve the account
  through `resolveAccount` (`lib/swarm/swarm-accounts.ts`) before asking the user. A
  signed-out account is refused, naming the ones that work. With no account named, the
  chosen one is checked. `unknown` is allowed. Starting an agent by hand is not checked,
  because that is where a user first signs in.
- The status comes from the agent's own files (`accountSignIn` in
  `src/shared/lib/agents/account-identity.ts`), so a login the provider has expired or
  revoked still reads as signed in.
- Every `swarm_start` worker must set `kind`: `logic` goes to Claude, `ui` (UI and
  animation) goes to Codex, `other` goes to any. A mismatch is refused unless the right
  agent is unavailable or signed out everywhere. The kind is the lead's own label;
  nothing checks it against the work.
- A worker can set its own `agentId` and `account`, so one swarm can mix agents. The
  approval window then shows each worker's agent and account.
- Swarms started from the Launch swarm window have no kind and aren't routed.
