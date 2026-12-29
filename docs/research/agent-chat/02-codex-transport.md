# Codex as a structured chat: transport research

Research only, 2026-12-25. No app code changed. CLI: `codex-cli 0.180.0`
(`~/.nvm/.../v22.23.4/bin/codex`).

## Evidence labels and limits

- **RUN**: verified by a command run for this report.
- **FILE**: verified by reading a file in this repo or `../chain-sdk`.
- **SRC**: read in upstream source at tag `rust-v0.180.0` (commit `cc8ab2e`,
  <https://github.com/openai/codex/tree/rust-v0.180.0/codex-rs>). Not run.
- **INFER**: my conclusion.

**No signed-in Codex was available** (`agent-accounts/amn/codex` has no
`auth.json`, checked by existence only). Probes were limited to schema
generation, help, feature listing and `initialize`. **No thread was started and
no model turn ran**, so every statement about threads, turns, items, approvals,
resume and handoff is schema or source evidence, not observed behaviour.

Probes used a throwaway `HOME` and `CODEX_HOME` under `$TMPDIR`. One exception:
my first `codex --version` and `--help` calls ran with `CODEX_HOME` unset, so
against the Default home. They made no model request. The Unix-socket probe also
put its socket in `/tmp` (removed afterwards), outside `$TMPDIR`.

## Recommendation

1. **Use `codex app-server` over stdio**, started with
   `desktop.processRunner.run` (`keepStdinOpen`, `write`, `env`, `cwd`), one
   process per Codex account, started lazily, behind a new
   `src/platform/codex-app-server.ts`.
2. **Stay on the stable surface** (`capabilities.experimentalApi: false`).
3. **Treat webview reload as the blocking gap.** Ask Chain for reattachable pipe
   processes (see "Chain fit").
4. **Treat terminal and chat as one writer at a time** per thread, with an
   explicit handoff.
5. **Before building, run one signed-in (or fake-provider) spike** covering the
   list under "Open questions".

### Alternatives rejected

| Option | Why not |
| --- | --- |
| `codex exec --json` | One process per turn. No token deltas in its event set, no steer. Command and file approvals are **rejected** in exec mode and MCP elicitations are auto-cancelled (SRC `exec/src/lib.rs` `handle_server_request`; events in `exec/src/exec_events.rs`). Fine for headless one-shots, not for a chat with approvals. |
| Tailing rollout files | Read-only: no input, approvals, interrupt or live deltas. The format is internal and moving (`Thread.path` is marked UNSTABLE, `historyMode` can be paginated, `migrate-rollouts` exists, and cold files can become `.jsonl.zst` under `local_thread_store_compression`, under development and off by default: SRC `rollout/src/compression.rs:27`, `features/src/lib.rs:1757`). Keep it only for what the app already does (history list, usage). |
| Shared daemon + `app-server proxy` | Would survive reloads, but `proxy` relays raw bytes to a **WebSocket** on the Unix socket, not JSONL (SRC `app-server-transport/src/transport/unix_socket.rs:9`; my JSONL probe got no reply but is inconclusive, with no positive control). WebSocket frames need non-UTF-8 bytes and `write()` takes only strings (FILE process-runner CONTRACT). It also reintroduces the daemon conflict in `docs/features/codex-lead-probe.md`. |
| `app-server --listen ws://127.0.0.1:…` from the webview | **The server answers 403 to any request with an `Origin` header** (RUN: `tauri://localhost` and `http://localhost:1420` got 403, no Origin got 101; SRC `websocket.rs:100-108`). A webview always sends Origin. It would need a native WebSocket client. |
| PTY (`desktop.terminal`) as the pipe | Works only with `stty raw -echo` (RUN, below) and needs a shell line, merged stderr and a bounded backlog. Only worth considering as a stopgap for reload. |

## `codex app-server`

`--help` marks `app-server`, `generate-ts` and `generate-json-schema`
`[experimental]` (RUN). So the whole protocol is formally experimental, even the
part without per-method experimental gating.

### Schema generation (RUN)

```
codex app-server generate-json-schema --out DIR [--experimental]
codex app-server generate-ts          --out DIR [--experimental]
```

| | stable | with `--experimental` |
| --- | --- | --- |
| client requests | 111 | 197 |
| server requests | 10 | 10 |
| server notifications | 88 | 88 |
| client notifications | 1 (`initialized`) | 1 |

Identical notification lists do not mean all notifications are stable: several
carry EXPERIMENTAL or UNSTABLE doc comments (below).

### Framing and initialize (RUN)

- JSON-RPC without the `jsonrpc` field, one JSON object per line on stdio.
- Send `initialize {clientInfo:{name,title,version}, capabilities:{experimentalApi}}`,
  then the `initialized` notification.
- Result: `{userAgent, codexHome, platformFamily, platformOs}`. `userAgent`
  carries the server version; `codexHome` confirms which account you reached.
- A request before initialize: `-32600 "Not initialized"`. A second initialize:
  `-32600 "Already initialized"`.
- An unknown method: `-32600 "Invalid request: unknown variant …"` (the message
  lists every method, so it is very long).
- Right after initialize an unsolicited `remoteControl/status/changed` arrives.
  The client must tolerate notifications at any time. `initialize` also accepts
  `optOutNotificationMethods` (SRC README).
- Closing stdin ends the process (exit 0). No daemon was started. Stdio is
  single-client mode and shuts down when stdin closes (SRC
  `app-server/src/lib.rs:859`, `:1243`). INFER: in-flight turns die with it.
- A fresh `CODEX_HOME` made app-server fetch the public plugins repo from
  GitHub, and a `git fetch` child was **still running just after app-server
  exited**. It was gone by the next check, without my stopping it.
- Error code `-32001` means overloaded and the shared transport layer returns it
  (SRC `app-server-transport/src/transport/mod.rs:240`); retry with back-off.

### Threads

All in the stable schema (RUN). Behaviour not observed.

| Method | Key params | Notes |
| --- | --- | --- |
| `thread/start` | `cwd, model, modelProvider, approvalPolicy, approvalsReviewer, sandbox, config, baseInstructions, developerInstructions, personality, serviceTier, ephemeral` | Response has `thread` (with `id`) plus the resolved `model`, `sandbox`, `approvalPolicy`, `reasoningEffort`, `instructionSources`. |
| `thread/resume` | `threadId` + the same overrides, `excludeTurns` | Response adds history cursors. Experimental: `history`, `path` (marked "Codex Cloud, do not use"), `initialTurnsPage`. |
| `thread/fork` | `threadId, lastTurnId`, overrides | `beforeTurnId` is experimental. `Thread.forkedFromId` records the parent. |
| `thread/list` | `cwd, limit, cursor, sortKey, sortDirection, searchTerm, archived, sourceKinds, modelProviders, currentAccountOnly` | `cwd` gives per-project listing directly. `parentThreadId`, `projectId` experimental. |
| `thread/read` | `threadId, includeTurns` | Reads without resuming. INFER: takes no writer lock, so it can show a terminal-held thread read-only. |
| `thread/turns/list`, `thread/items/list` | cursors | Paged history. Full hydration through `thread/read` is deprecated for paginated threads. |
| others | `thread/name/set`, `archive`, `unarchive`, `delete`, `compact/start`, `revert`, `unsubscribe`, `goal/*`, `section/*`, `loaded/list` | Useful for per-project management. |

`thread/queue/*` (message queue), `thread/search*`, `thread/settings/update` and
`project/*` are **experimental only**.

`Thread` (stable): `id, sessionId, name, preview, cwd, createdAt, updatedAt,
recencyAt, status, turns, forkedFromId, parentThreadId, source, threadSource,
originator, cliVersion, gitInfo, model, modelProvider, reasoningEffort,
historyMode, ephemeral, path` (UNSTABLE). `status` is `notLoaded | idle |
systemError | active{activeFlags: waitingOnApproval | waitingOnUserInput}`,
which maps onto the app's "working / needs you / idle" without screen scraping.
Use `id` for resume: `id` is the thread's UUIDv7, while `sessionId` is shared by
all threads of one session tree (RUN: generated `Thread.ts` doc comments).

`thread/list` without `sourceKinds` returns interactive sources only (RUN:
`ThreadListParams.ts`), which are `cli`, `vscode`, `atlas` and `chatgpt` (SRC
`rollout/src/lib.rs:101`). So TUI threads are listed and `codex exec` threads are
not. `app-server --session-source` defaults to `vscode` (SRC
`app-server/src/main.rs:55-62`), so INFER: threads started by Lazify's chat are
listed too, and are labelled as VS Code sessions unless the app passes another
source.

A thread with no user message yet has no rollout: `thread/resume` fails with
`no rollout found for thread id` (SRC test
`thread_resume_rejects_unmaterialized_thread`, `thread_resume.rs:724`). A held
thread fails with `-32600 "thread <id> already has an active writer"` and resumes
once the holder shuts down (SRC `thread_resume.rs:589-665`).

Rejoining: after `thread/resume` on a running thread the server replays
`item/started` for unfinished items, including streamed text and the last
20,000 characters of command output, best effort (SRC README "Rejoining a
running thread"). This helps only if the server process is still reachable.

### Turns

| Method | Params | Response |
| --- | --- | --- |
| `turn/start` | `threadId, input[], cwd, model, effort, summary, approvalPolicy, approvalsReviewer, sandboxPolicy, serviceTier, personality, outputSchema, clientUserMessageId` | `{turn}` |
| `turn/steer` | `threadId, expectedTurnId, input[], clientUserMessageId` | `{turnId}` |
| `turn/interrupt` | `threadId, turnId` | `{}` |

`input[]` types: `text`, `image`, `localImage`, `audio`, `localAudio`, `skill`,
`mention`. `expectedTurnId` guards a steer against a turn that already ended.
`Turn.status`: `completed | interrupted | failed | inProgress`. Experimental on
`turn/start`: `collaborationMode` (plan mode), `additionalContext`,
`permissions`, `multiAgentMode`.

### Items and events, mapped to chat UI

Lifecycle: `turn/started`, `item/started`, deltas, `item/completed`,
`turn/completed`. Treat `item/completed` as authoritative and deltas as a preview
(INFER).

| `ThreadItem.type` | UI | Live updates |
| --- | --- | --- |
| `userMessage` | user bubble (`clientId` matches `clientUserMessageId`, for de-duplication) | |
| `agentMessage` (`phase`, `questions`) | assistant message | `item/agentMessage/delta` |
| `reasoning` | collapsible thinking | `item/reasoning/summaryTextDelta`, `summaryPartAdded`, `textDelta` |
| `plan` | plan block | `item/plan/delta` (EXPERIMENTAL), `turn/plan/updated` |
| `commandExecution` (`command, cwd, status, exitCode, durationMs, aggregatedOutput, commandActions`) | tool card | `item/commandExecution/outputDelta`, `terminalInteraction` |
| `fileChange` (`changes[{path, kind: add\|delete\|update+move_path, diff}]`) | diff view | `item/fileChange/patchUpdated`, `turn/diff/updated`; `item/fileChange/outputDelta` is deprecated |
| `mcpToolCall`, `dynamicToolCall`, `functionCallOutput` | tool card | `item/mcpToolCall/progress` |
| `webSearch`, `imageView`, `imageGeneration`, `sleep` | small tool rows | |
| `collabAgentToolCall`, `subAgentActivity` | subagent rows | |
| `hookPrompt`, `enteredReviewMode`, `exitedReviewMode`, `contextCompaction` | system markers (`thread/compacted` is deprecated) | |

Also: `thread/tokenUsage/updated` (context meter), `thread/name/updated`,
`thread/status/changed`, `error`, `warning`, `guardianWarning`, `configWarning`,
`deprecationNotice`, `model/rerouted`, `serverRequest/resolved` (dismiss an
approval card), `item/autoApprovalReview/*` (UNSTABLE).

### Server requests: approvals and questions

The server sends a JSON-RPC **request**; the turn waits for the response.

| Method | Reply |
| --- | --- |
| `item/commandExecution/requestApproval` | `{decision}`: `accept`, `acceptForSession`, `acceptWithExecpolicyAmendment`, `applyNetworkPolicyAmendment`, `decline`, `cancel` |
| `item/fileChange/requestApproval` (`grantRoot` UNSTABLE) | `accept`, `acceptForSession`, `decline`, `cancel` |
| `item/permissions/requestApproval` | `{permissions, scope?, strictAutoReview?}` |
| `mcpServer/elicitation/request` | `{action, content?, _meta?}`. INFER from exec's handling: MCP tool approvals arrive here too, so it is required, not optional. |
| `item/tool/requestUserInput` | `{answers}` |
| `item/tool/call` | only if dynamic tools are registered (experimental) |
| `account/chatgptAuthTokens/refresh`, `attestation/generate`, `applyPatchApproval`, `execCommandApproval` | not expected for this client (last two are the older API); answer with a JSON-RPC error |

- The file-change request carries only `itemId` and `reason`, so the diff must
  come from the matching `fileChange` item (INFER from the schema).
- `availableDecisions` and `additionalPermissions` on the command request are
  experimental. Without them the client chooses which buttons to show.
- Managed "human command" checkpoints (`kind: "humanCommand"`) reach only clients
  that opt in with `experimentalApi` and `requiredHumanApproval`; with no capable
  client the command is rejected (SRC README, top).
- Pending approvals are replayed to a client that reconnects to the same server
  (SRC README). A stdio server has no reconnect.
- **User-input requests are effectively plan-mode only.** `request_user_input` is
  offered in Plan mode, or in Default mode behind
  `default_mode_request_user_input` (under development, off: RUN
  `features list`; SRC `tools/src/tool_config.rs:6-13`,
  `protocol/src/config_types.rs:715`). *Selecting* Plan mode on `turn/start` needs
  the experimental `collaborationMode`, but the **stable** `ThreadResumeResponse`
  reports a thread's `collaborationMode`. INFER: a thread left in Plan mode in the
  terminal may ask questions after resume even with `experimentalApi: false`, so
  the question card is required. Its types are marked EXPERIMENTAL although in
  the stable schema. `agentMessage.questions` also exists; what fills it was not
  established.

### Models, account, rate limits (stable schema, not called)

- `model/list {limit, cursor, includeHidden}` returns `id, model, displayName,
  description, isDefault, hidden, defaultReasoningEffort,
  supportedReasoningEfforts, inputModalities, serviceTiers, upgrade`. Enough for
  the composer's model and effort pickers with no hard-coded list.
- `account/read` returns `account` (`apiKey | chatgpt{email, planType,
  workspaceName} | amazonBedrock | gcp`), `userId`, `requiresOpenaiAuth`.
- `account/rateLimits/read` returns `rateLimits` and `rateLimitsByLimitId` with
  windows `{usedPercent, windowDurationMins, resetsAt}`, plus
  `account/rateLimits/updated`. **INFER: this can replace
  `src/shared/lib/agents/codex-usage-api.ts`**, which reads `~/.codex/auth.json`
  and covers only Default (FILE, lines 17-18). Asking each account's app-server
  would cover every account without the app touching a token.
- `account/usage/read` gives daily token buckets.
- `account/login/start` exists, but keep sign-in in the terminal (agents
  AGENTS.md rule).

## `codex exec --json` (SRC, help RUN)

Events: `thread.started {thread_id}`, `turn.started`, `item.started | updated |
completed`, `turn.completed {usage}`, `turn.failed`, `error`. Items:
`agent_message`, `reasoning`, `command_execution`, `file_change` (completed
only), `mcp_tool_call`, `tool_call`, `web_search`, `todo_list`,
`collab_tool_call`, `error` and a few more. Follow-ups use `codex exec resume
<id>`; `codex exec fork` exists. It does hand you the thread id in its first
line.

## Rollout files (FILE)

The app already reads them: `agent-sessions.ts` walks `sessions/YYYY/MM/DD`,
reads only file heads, caps Codex probing at 400 files and accepts only
`.jsonl`; `usage/codex-events.ts` reconciles token events. Consequences:

- `thread/list {cwd}` is a better source for the chat session list than the
  walk, once an app-server is running for that account.
- If compression is ever enabled by default, `.jsonl.zst` sessions drop out of
  the current walk. Record as a future risk.

## Accounts (`CODEX_HOME`)

- `CODEX_HOME` is per process (RUN: `codexHome` in the initialize result followed
  it). So **one app-server per account**, many threads with different `cwd` in it.
- Build the env only with `accountEnvFor` / `accounts-store.ts`; Default sets no
  variable (FILE, agents AGENTS.md).
- Config, MCP servers, sign-in, history and writer locks are all per home. A
  thread cannot move between accounts through `thread/resume` (INFER).
- The app's existing "hand a session to another account"
  (`src/shared/lib/agents/handoff/handoff.ts`, FILE) does not move a Codex thread
  either: only Claude-to-Claude copies the transcript. For Codex it builds a text
  "brief" (first request plus the last 20 turns, tokens redacted) that opens a
  **new** session. In chat this becomes `thread/start` on the target account's
  server with the brief as the first turn, shown as a new linked conversation.
  It reads the rollout file, so it depends on that format.
- Rejected: one server switching logins with `accountSession/list|add|switch`.
  These are experimental, the switch is server-wide rather than per thread
  (INFER), and it would bypass the app's one-folder-per-account model.
- Refuse a signed-out account before starting a chat (`accountSignIn`), as swarm
  tools do.

## Sandbox, approvals, MCP, per thread or per process

| Setting | Process launch (`-c`, `--enable`) | `thread/start` / `resume` | `turn/start` |
| --- | --- | --- | --- |
| sandbox | yes | `sandbox`: `read-only`, `workspace-write`, `danger-full-access` | `sandboxPolicy` (adds `writableRoots`, `networkAccess`, `externalSandbox`) |
| approval policy | yes | `untrusted`, `on-request`, `never`, or `granular{...}` | same |
| approvals reviewer | yes | `user`, `auto_review` | same |
| model, effort | yes | `model` (effort via `config`) | `model`, `effort` |
| instructions | yes | `baseInstructions`, `developerInstructions` | no |
| MCP servers, other keys | yes | `config` map (upstream tests set `thread_unload_delay_secs` this way) | no |

- `on-failure` is not an accepted approval policy in the 0.180.0 schema.
- `app-server` takes `-c` but not `-s` or `-a` (RUN help).
- The swarm lead flags (`agents.enabled=false`, `mcp_servers.lazify-swarm.url`,
  `…bearer_token_env_var`, `shell_environment_policy.ignore_default_excludes=false`,
  `features.shell_snapshot=false`; FILE `swarm-server.ts` `LEAD_WIRING.codex`)
  could go in the thread's `config`. INFER, untested: the token **variable** is
  read from the server process's environment, so two leads with different tokens
  in one server need different variable names set at launch, per-thread headers,
  or a dedicated app-server per lead. A dedicated process is the simplest.
- `config/mcpServer/reload` and `mcpServerStatus/list` let the UI show MCP state.
- INFER: whether overrides apply when resuming an already loaded thread is
  unverified.

## `--no-daemon`

- `codex app-server` **rejects** `--no-daemon` (RUN: `unexpected argument`). A
  stdio app-server is its own server and started no daemon at `initialize`.
- The requirement still applies to **terminal** sessions, which
  `agent-registry.ts:57` already starts with `--no-daemon` when supported (FILE).
- Ownership is an exclusive OS file lock per thread in
  `$CODEX_HOME/thread-writer-locks/<id>.lock`; a second writer gets
  `thread <id> already has an active writer` (SRC `rollout/src/writer_lock.rs:100`).
  A chat app-server is therefore one more possible holder: a terminal `codex
  resume` of a thread the chat still has loaded should hit the same "open in
  another app" dialog (INFER). Never type into that dialog: `f` forks
  (codex-lead-probe).

## Moving a thread between terminal and chat

Feasible as a **sequential handoff** (INFER from the lock code, the schema and
the 0.179.0 matrix in codex-lead-probe). Same account, same `CODEX_HOME`. None of
it was run on 0.180.0.

**Terminal to chat**

1. Know the thread id (next section).
2. Wait for the turn to finish, then exit or kill the TUI. With `--no-daemon` the
   process owns the lock, so it is released at exit.
3. `thread/resume {threadId}`.
4. If it fails with "active writer": a daemon or another app holds it (a thread
   started before `--no-daemon`, or outside Lazify). Show the history read-only
   with `thread/read`, offer retry after about a minute of idleness, or
   `thread/fork` as an explicit user choice. Forking a held thread worked from
   the TUI's `f` on 0.179.0 (observed in codex-lead-probe). INFER the same for
   `thread/fork`: the paginated fork path takes only in-process locks on its
   source (SRC `thread-store/src/local/paginated_fork.rs:87`,
   `local/mod.rs:171`). I found no upstream test of it.

**Chat to terminal**

1. Require no active turn and no pending approval.
2. `thread/unsubscribe`. An idle, unsubscribed thread unloads after
   `thread_unload_delay_secs`, **default 60** (SRC `core/src/config/mod.rs:4493`;
   this matches the 67 s the probe saw). Pass
   `config: {thread_unload_delay_secs: 0}` on `thread/start` and `resume` to
   release at once: upstream tests set it per thread and then resume the thread
   cold (SRC `thread_unsubscribe.rs:186-235`, case `immediate_persistent`).
   Unsubscribing during a turn leaves the turn running. Killing the whole account
   server also releases every lock, but ends its other threads.
3. Start `codex --no-daemon resume <id>` in a terminal. A chat with no user
   message yet cannot be handed over (no rollout).

The terminal's approval choices are narrower: `-a` lists only `on-request` and
`never` (RUN help), while the protocol also accepts `untrusted` and `granular`.
Do not assume a chat thread's policy carries into the TUI unchanged.

**Both at once** is possible only if the TUI attaches to the same server
(`codex resume <id> --remote unix://PATH` or `ws://…`). Lazify's own client then
needs a native WebSocket or socket client (rejected above for now). The 0.179.0
probe also found `--remote` sessions stopping on a `shell_snapshot` restart
prompt with lead flags. Treat this as a later phase.

## Thread ids and request 33

`docs/chain-sdk-requests/33-know-which-conversation-an-agent-run-holds.md`

- **Chat-started threads: solved without Chain.** `thread/start`, `resume` and
  `fork` return `thread.id` before any turn (RUN: schema). The app can store it
  with the conversation immediately.
- **Terminal runs: not solved.** A separate app-server has no link to the PTY
  that runs a TUI. `thread/list {cwd}` only lists candidates, the same guess as
  reading files.
- The request text is **out of date**: it says the app refuses when unsure, but
  `codexSessionIdsFor` in `src/platform/agents.ts` (about line 348) now assigns
  ids by matching each run's start time to the UUIDv7 time of new transcripts
  (FILE). That is still a heuristic: two sessions started close together can be
  swapped. The request should stay open for terminals, with its text updated.
- Creating the id first (`thread/start`, then `codex resume <id>`) **does not
  work for an empty thread**: it has no rollout until the first user message
  (SRC, `thread_resume.rs:724`). Running a first turn through app-server and then
  opening the TUI would give an exact id, at the cost of the user's first turn
  happening outside the terminal.

## Chain fit

What works today (FILE `process-runner/CONTRACT.md`): literal argv, login-shell
`PATH` (finds the nvm `codex`), `cwd` inside a folder grant, `env` override,
long-lived stdin, streamed UTF-8 stdout, process-tree kill, kill on quit. The app
must split lines itself and keep stderr separate. No new capability is needed for
the happy path.

**Gap: a webview reload orphans the server.** Process handles live in a
JavaScript module map (`chain-sdk/packages/sdk/src/process-runner.ts`,
`pending`), there is no `list` or `attach`, and `release_abandoned_work` on page
load does not touch processes (`packages/cli/templates/lib.rs:104-120`) (FILE).
INFER: after a reload (including dev hot reload) the app-server keeps running
with stdin open, holds its thread locks, may wait forever on an approval, and the
app can neither talk to it nor kill it. A new server then gets "active writer".

**Request to describe (next free number is 44): pipe processes that survive a
reload.** Native `process_runner_kill` and `process_runner_write` already take a
process id (`templates/lib.rs:1189-1203`), so the gap is mainly list, attach and
a backlog, plus by-id calls in the SDK. What the app needs:

- start a stdio program owned by Chain Core, with the app's own label and
  metadata;
- after a reload, list running ones and reattach with no gap: recent stdout
  replayed with sequence numbers, then live output;
- write to stdin and kill by id after reattaching;
- stdout and stderr kept separate, whole lines never cut by the backlog limit;
- killed with the app, as now.

The terminal capability already promises most of this for PTYs (`list`,
`attach`, backlog).

**Stopgap if that is slow:** run app-server under `desktop.terminal` as
`sh -c 'stty raw -echo; exec codex app-server'`. RUN (Python PTY, not through
Chain): a 5,108-byte `initialize` got its response with `stty raw -echo`, and got
none under the default tty. The client must not write until `stty` has run (the
probe waited 2.5 s; a real client needs a ready signal, for example a marker
printed by the shell line before `exec`). Costs: stderr mixes into stdout, the backlog drops
old chunks (default 512 KiB, so history must be re-read with `thread/read`),
JSON-RPC ids and pending approvals must be reconstructed, and the constant shell
line bends the terminal capability's intent.

## Surviving version changes

- The command is experimental; expect renames. Generate TypeScript types from
  the installed CLI during development and commit the subset the app uses, with
  the CLI version noted. Diff on upgrade.
- Read the version from `userAgent` (or `codex --version`); set a minimum, and
  fall back to "open in terminal" below it.
- Parse leniently: ignore unknown notifications, unknown fields and unknown item
  types (render a generic tool row).
- **Always answer an unknown server request with a JSON-RPC error.** Silence can
  stall the turn.
- Do not depend on experimental methods, `UNSTABLE` payloads or deprecated
  notifications.
- Do not pass `--strict-config`; unknown `-c features.*` keys are version
  sensitive (codex-lead-probe).
- Pin behaviour with recorded JSONL transcripts as test fixtures, one per tested
  CLI version.

## Open questions

For a signed-in or fake-provider spike (the codex-lead-probe method):

1. Real event order for a turn with a command, a patch and an approval.
2. Does the TUI picker show app-server threads, and which `source` should Lazify pass?
3. Handoff both ways on 0.180.0, including `thread_unload_delay_secs: 0` and
   `thread/fork` of a held thread.
4. Do per-thread `config` MCP servers and token variables work, and do overrides
   apply to an already loaded thread?
5. Does `account/rateLimits/read` return the same numbers as the usage API?
6. What happens to a pending approval and a running command when stdin closes?
7. Does a resumed Plan-mode thread raise `requestUserInput` for a stable client?
8. What fills `agentMessage.questions`?
9. Memory and startup cost of one app-server per account.

## Risks

- Experimental protocol with a fast release cadence.
- Reload orphaning, above. Highest.
- Two writers: chat and a terminal (or swarm lead) on one thread. The app needs
  one owner record per thread and should refuse the second.
- Approval UI is now Lazify's job. A dropped or mis-routed server request stalls
  a turn; `acceptForSession` and `danger-full-access` need clear wording.
- Autopilot, attention detection and swarm input all read or type into terminals
  (FILE `src/platform/agents.ts`); chat sessions need their own path from
  `thread/status/changed` and server requests.
- A shared per-account server is a shared failure: one crash drops all its chats.
  Threads are on disk, so restart and `thread/resume` (INFER).
- Orphaned helper children (seen with the plugin fetch).
