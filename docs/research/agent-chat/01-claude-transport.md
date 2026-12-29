# Claude Code as a structured chat: transport research

Researched 2026-12-25. Lazify sessions run CLI **2.1.358**; see §15 for the
re-check on it. The main body was probed on **2.1.267**, a second (nvm) install
on the same machine (macOS arm64). Agent SDK types
read (package unpacked, not installed): `@anthropic-ai/claude-agent-sdk`
**0.3.267**, the release that matches CLI 2.1.267, so `sdk.d.ts` and `sdk.mjs`
references below mean that version unless 0.3.358 (latest) is named. The web docs
describe newer CLIs. Research only; no app code changed.

Tags used below:

- **VERIFIED**: seen in a command I ran, or in a file I read (file:line).
- **DOCUMENTED**: stated in official docs or the SDK's type file, not observed.
- **INFERRED**: my conclusion from the above. Treat as unproven.

## 1. Recommendation

Drive each chat with **one long-lived `claude -p` process in stream-json mode**,
spoken to directly from `src/platform` over `desktop.processRunner`. Resume by
session ID whenever that process is not running.

```
claude -p --input-format stream-json --output-format stream-json --verbose
       --include-partial-messages --replay-user-messages
       --permission-prompt-tool stdio
       (--session-id <uuid> | --resume <uuid>)
       + what openAgentTerminal already adds (--settings, --append-system-prompt, --mcp-config, …)
       env: the account's CLAUDE_CONFIG_DIR
```

Conditions that come with it:

1. **Lazify must enforce one writer per session ID.** The CLI does not. Two
   writers branch the transcript and messages disappear (§5).
2. **Lazify must check folder trust itself.** `-p` never shows the trust dialog
   and runs the project's hooks and `.mcp.json` servers. The current check is not
   strict enough for this (§7).
3. **A webview reload must not strand a live process.** This probably needs a
   Chain request (§9).
4. **Part of the protocol is undocumented** (`--permission-prompt-tool stdio`
   and the `control_request` envelope). Keep it in one module, feature-detect,
   and pin it with recorded fixtures (§8).
5. **The subscription position is acceptable for a user's own unmodified CLI,
   but not explicitly blessed for a third-party chat UI** (§6). The lead should
   carry this as an open risk.

### Rejected alternatives

| Alternative | Why not |
| --- | --- |
| Agent SDK in a Node bundle under `node/` | Same CLI and same wire protocol underneath, plus a second protocol of our own between the webview and Node, a Node requirement, and SDK/CLI version skew (the machine has both 2.1.267 and 2.1.358 installed). Details in §10. **Best fallback** if the raw protocol breaks often. |
| Tail the transcript JSONL of an interactive terminal session | No partial text, no permission requests, no way to answer except typing into the TUI. Good only for history and a read-only view (§11). |
| Parse the PTY screen into chat bubbles | Same answering problem, and layout-dependent. |
| One `claude -p --resume` process per turn (the pattern named in the processRunner contract) | Simpler lifecycle, but permission prompts still need open stdin, mid-turn messages and clean interrupt are lost, and every turn pays process start. |
| `--bare` | Never reads OAuth, so it cannot use a subscription login. DOCUMENTED (`headless.md`). |

## 2. Coverage of the assignment

| Item | Result | Status | Section |
| --- | --- | --- | --- |
| `-p` with stream-json in and out | Works | VERIFIED | §3 |
| Partial messages | `stream_event` with raw API events | VERIFIED | §4.2 |
| Multi-turn over one process | Works; `system/init` repeats each turn | VERIFIED | §3 |
| `--session-id`, `--resume` | Same ID kept on resume | VERIFIED | §5 |
| Permission prompts answered by host | Works only with a prompt tool set | VERIFIED | §4.3 |
| `--permission-prompts` | `none` denies; `host` alone did not reach a plain stdin client | VERIFIED | §4.3 |
| `--permission-prompt-tool` (MCP) | Works | VERIFIED | §4.3 |
| AskUserQuestion | Answered via `updatedInput.answers` | VERIFIED | §4.4 |
| Plan mode | Approve and reject both work | VERIFIED | §4.5 |
| Interrupt | Streaming, tool running, approval pending | VERIFIED | §4.6 |
| Images and files | Image block, text document block, `@file` | VERIFIED; PDF and binary documents not tried | §4.7 |
| Slash commands and skills | Custom command and `/context` work | VERIFIED; `/compact`, `/clear`, a skill invocation not tried | §4.8 |
| MCP config | stdio server connected and called | VERIFIED; HTTP transport not tried | §4.9 |
| Model and effort switching | Live, no restart | VERIFIED | §4.10 |
| Subagent events | `task_*` plus `parent_tool_use_id` | VERIFIED (foreground only) | §4.11 |
| Cost and usage events | `result`, `get_usage`, `get_context_usage` | VERIFIED | §4.12 |
| Error events | Bad resume, bad model, budget | VERIFIED | §4.13 |
| Rate-limit events | `allowed` observed; `rejected` not provoked | VERIFIED / DOCUMENTED | §4.13 |
| `CLAUDE_CONFIG_DIR` accounts | Probes ran under a non-default account | VERIFIED for one account; cross-account resume INFERRED | §7 |
| Terminal ↔ structured handoff | Lossless if never concurrent | VERIFIED | §5 |
| Subscription terms | Quoted | DOCUMENTED, partly open | §6 |
| vs transcript tailing | | | §11 |
| vs Agent SDK | | | §10 |

## 3. The process and its message flow

VERIFIED:

- A client writes one JSON object per line to stdin and reads one per line from
  stdout. stderr carries plain-text warnings and errors.
- `initialize` is optional for turns to run. It returns the command, agent and
  model lists, so send it first.
- One process served many turns. Each turn ends with one `result`. **A turn can
  also start without a user message**: when a background command finished, the CLI
  ran another turn by itself and emitted a second `result` with
  `user_message_uuids: null`.
- Closing stdin ends the process (exit 0 after a successful last turn, 1 after
  an error or interrupted last turn). With background work running this stops the
  work (§5).
- Start-up to `initialize` reply: about 0.3 to 1.2 s.
- An idle process used about **267 MB RSS** (one sample). It had no child
  processes with no MCP servers configured.
- Resuming emits **no history** on stdout. Only the new turn appears. Chat mode
  must read history from the transcript.
- An unknown input type (`{"type":"nonsense"}`) was ignored. An unknown control
  subtype returns `subtype:"error"`.

Order seen in a turn:

```
→ user
← command_lifecycle queued, started
← system/init                      (every turn)
← system/status requesting
← user (isReplay:true)             (--replay-user-messages)
← stream_event …                   (--include-partial-messages)
← rate_limit_event
← assistant (one per finished content block; blocks of one reply share message.id)
← control_request can_use_tool     ↔ → control_response
← user (tool_result + tool_use_result)
← result
← command_lifecycle completed | cancelled
```

## 4. Event shapes observed

Model text, IDs, paths and signatures are shortened or replaced. Account data was
redacted inside the probe harness before anything was written.

### 4.1 Start-up

```json
→ {"type":"control_request","request_id":"r1","request":{"subtype":"initialize"}}
← {"type":"control_response","response":{"subtype":"success","request_id":"r1","response":{…}}}
```

`initialize` response keys: `account, agents, analytics_disabled,
available_output_styles, commands[{name,description,argumentHint}],
current_permission_mode, fast_mode_disabled_reason, fast_mode_state,
ide_rc_auto_enable_gate, models, output_style, pid, remote_control_auto_enable,
remote_control_auto_on_by_default, remote_control_available, session_state`.
`account` is private; never log it.

```json
"models":[{"value":"default","resolvedModel":"claude-opus-5[1m]","displayName":"Default (recommended)",
  "description":"…","supportsEffort":true,"supportedEffortLevels":["low","medium","high","xhigh","max"],
  "supportsAdaptiveThinking":true,"supportsFastMode":true,"supportsAutoMode":true}, …]
```

`system/init` keys: `agents, analytics_disabled, apiKeySource, capabilities,
claude_code_version, cwd, fast_mode_disabled_reason, fast_mode_state,
mcp_servers, memory_paths, messaging_socket_path, model, output_style,
permissionMode, plugins, product_feedback_disabled, session_id, skills,
slash_commands, subtype, terminal_slash_commands, tools, type, uuid`.

```json
"capabilities":["interrupt_receipt_v1","interrupt_cancel_queued_v1","msg_lifecycle_v1"],
"permissionMode":"default", "apiKeySource":"none", "terminal_slash_commands":["doctor","color","reload-plugins"]
```

`--permission-mode manual` is reported as `default`.

### 4.2 User input and streaming

```json
→ {"type":"user","uuid":"<client uuid>","parent_tool_use_id":null,
   "message":{"role":"user","content":"Reply with exactly: ALPHA"}}
← {"type":"command_lifecycle","command_uuid":"<same uuid>","state":"queued|started|completed|cancelled","session_id":"…"}
← {"type":"user","message":{…},"parent_tool_use_id":null,"timestamp":"…","isReplay":true}
← {"type":"system","subtype":"status","status":"requesting"}
← {"type":"stream_event","parent_tool_use_id":null,"uuid":"…","session_id":"…",
   "event":{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"ALPHA"}}}
← {"type":"assistant","message":{"id":"msg_…","model":"claude-haiku-4-5-20251001","role":"assistant",
   "content":[{"type":"text","text":"ALPHA"}],"usage":{…}},"parent_tool_use_id":null}
```

`event.type` values seen: `message_start`, `content_block_start` (`thinking`,
`text`, `tool_use`), `content_block_delta` (`text_delta`, `thinking_delta`,
`signature_delta`, `input_json_delta`), `content_block_stop`, `message_delta`,
`message_stop`.

Tool input streams as JSON fragments that must be concatenated and parsed at
`content_block_stop`:

```json
{"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_…","name":"Agent","input":{},"caller":{"type":"direct"}}}
{"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":""}}
```

In the subagent run, **no `stream_event` had `parent_tool_use_id` set**, even
with `--include-partial-messages` and `--forward-subagent-text`. Subagent text
arrived only as whole `assistant` messages (one run).

**Thinking text is empty by default** (only a signature). With the undocumented
flag `--thinking-display summarized` a Haiku turn returned 203 characters of
thinking. `system/thinking_tokens {estimated_tokens, estimated_tokens_delta,
user_message_uuid}` arrives either way and can drive a "Thinking…" indicator.

### 4.3 Permission requests

**Without `--permission-prompt-tool`, a plain stdin client is never asked.**
The tool is denied (`system/permission_denied`), even with `initialize` sent and
`--permission-prompts` at its default `host`. `AskUserQuestion` and
`ExitPlanMode` are also **absent from the tool list**; with
`--permission-prompt-tool stdio` they are present. VERIFIED both ways.

`stdio` is not listed in `--help`, and the CLI reference
(<https://code.claude.com/docs/en/cli-reference>) documents the flag only for MCP
tool names. The Agent SDK passes `--permission-prompt-tool` with `stdio`
(`sdk.mjs` 0.3.267, VERIFIED by search).

```json
← {"type":"control_request","request_id":"<uuid>","request":{
   "subtype":"can_use_tool","tool_name":"Bash","display_name":"Bash",
   "input":{"command":"touch allow_me","description":"Create an empty file named allow_me"},
   "description":"Create an empty file named allow_me",
   "permission_suggestions":[
     {"type":"addRules","rules":[{"toolName":"Bash","ruleContent":"touch allow_me"}],"behavior":"allow","destination":"localSettings"},
     {"type":"addDirectories","directories":["<cwd>"],"destination":"session"},
     {"type":"setMode","mode":"acceptEdits","destination":"session"}],
   "blocked_path":"<path, when relevant>","tool_use_id":"toolu_…"}}

→ {"type":"control_response","response":{"subtype":"success","request_id":"<same>",
   "response":{"behavior":"allow","updatedInput":{…},"updatedPermissions":[…]}}}
→ {… "response":{"behavior":"deny","message":"…"}}
```

VERIFIED behaviour:

| Answer | What happened |
| --- | --- |
| allow | Tool ran. |
| deny + message | `tool_result` with `is_error:true` and the message; `tool_result_meta[{id, non_execution_kind:"permission-rule"}]`. |
| allow + edited `updatedInput` | The edited command ran. **The model was not told** and reported the original as done. The `assistant` `tool_use` also still shows the original. Show the executed input in the UI, or do not offer editing. |
| allow + `updatedPermissions:[setMode acceptEdits, session]` | `system/status {permissionMode:"acceptEdits"}`; the next Edit ran without asking. |
| interrupt while pending | `control_cancel_request {request_id}` arrives. Remove the card. |

- A `localSettings` suggestion writes to the project's
  `.claude/settings.local.json` if echoed back. DOCUMENTED
  (`agent-sdk/typescript.md`, `user-input.md`). Label "Always allow" accordingly.
- Other request fields (`title`, `decision_reason`, `decision_reason_type`,
  `requires_user_interaction`, `suppress_always_allow_rule`, `default_to_no`,
  `agent_id`, `mcp_server`). DOCUMENTED (`sdk.d.ts`); honour
  `suppress_always_allow_rule` and `default_to_no`.
- With `--replay-user-messages`, the CLI echoes our own `control_response` back
  on stdout. Ignore it.

Other routes:

- `--permission-prompts none`: `permission_denied` with
  `decision_reason_type:"asyncAgent"`, "no approval surface in this session".
- MCP prompt tool (`--permission-prompt-tool mcp__probe__approve`): called with
  `{tool_name, input, tool_use_id}`; returning the text
  `{"behavior":"allow","updatedInput":…}` ran the tool. This is fully documented,
  and Lazify already runs an MCP server, so it is a fallback if `stdio` changes.
  It would not restore a cancel signal or in-band ordering (INFERRED).

### 4.4 AskUserQuestion

```json
← can_use_tool: tool_name "AskUserQuestion", "requires_user_interaction":true,
  input {"questions":[{"question":"Tea or Coffee?","header":"Preference","multiSelect":false,
          "options":[{"label":"Tea","description":"…"},{"label":"Coffee","description":"…"}]}]}
→ {"behavior":"allow","updatedInput":{"questions":[…same…],"answers":{"Tea or Coffee?":"Coffee"}}}
← tool_result "Your questions have been answered: \"Tea or Coffee?\"=\"Coffee\". …"
  tool_use_result {"questions":[…],"answers":{"Tea or Coffee?":"Coffee"}}
```

Multi-select answer encoding and free-text "Other" were not tried. DOCUMENTED:
`AskUserQuestion` is not available in subagents.

### 4.5 Plan mode

```json
→ {"type":"control_request","request_id":"r2","request":{"subtype":"set_permission_mode","mode":"plan"}}
← control_response … {"mode":"plan"}
← assistant tool_use Write  <CONFIG_DIR>/plans/<slug>.md
← can_use_tool "ExitPlanMode" input {"plan":"<markdown>","planFilePath":"<CONFIG_DIR>/plans/<slug>.md"}
→ allow → tool_result "User has approved your plan. You can now start coding. …"
← system/status permissionMode "default"
```

- The plan file is written into the account's config folder without asking.
- After approval the next Bash call still asked, so approval did not loosen
  permissions.
- Rejecting with `message:"Revise: the file must be named f.txt."` reached the
  model, but in this **one Sonnet sample** it read the bare message as a possible
  prompt injection and did not follow it. Wording deny messages as clearly coming
  from the user ("The user rejected this plan and said: …") should help
  (INFERRED, not tested).

### 4.6 Interrupt, queueing and steering

```json
→ {"type":"control_request","request_id":"r3","request":{"subtype":"interrupt"}}
← {"type":"control_response","response":{"subtype":"success","request_id":"r3","response":{"still_queued":["<uuid>"]}}}
← {"type":"user","message":{"role":"user","content":[{"type":"text","text":"[Request interrupted by user]"}]}}
← {"type":"result","subtype":"error_during_execution","is_error":true,"terminal_reason":"aborted_streaming",
   "errors":["[ede_diagnostic] …"]}
```

| Case | Result (VERIFIED) |
| --- | --- |
| During streaming | `terminal_reason:"aborted_streaming"`; the process accepted the next turn. |
| During a running tool | Task stopped (`task_notification status:"stopped"`), `"[Request interrupted by user for tool use]"`, `terminal_reason:"aborted_tools"`. |
| During a pending approval | `control_cancel_request`, then the same as above. |
| With a message queued behind | It is listed in `still_queued` and **runs next** by itself. |
| `cancel_queued:true` | `{"still_queued":[],"cancelled":["<uuid>"]}`; it does not run. |
| Message sent mid-turn, no interrupt, between tool calls | Folded into the running turn; one `result` with `user_message_uuids:[first, second]`. |
| Message sent mid-turn while text streams | Runs as its own turn afterwards. |

So the composer can stay enabled during a turn. Track messages by `uuid` with
`command_lifecycle`, and give Stop both meanings (stop this turn; stop and drop
the queue). An interrupted turn's `error_during_execution` is not a failure and
must not be shown as one.

### 4.7 Images and files

```json
"content":[{"type":"image","source":{"type":"base64","media_type":"image/png","data":"…"}},
           {"type":"text","text":"Main colour of this image? One word."}]
"content":[{"type":"document","source":{"type":"text","media_type":"text/plain","data":"…"},"title":"memo.txt"}, …]
```

Both were understood. `Read @note.txt` was answered with no tool call, and the
transcript has an `attachment/file` record, so `@` mentions expand in `-p`.
Data goes over stdin, so no argv limit applies. PDF and large images not tried.

### 4.8 Slash commands and skills

- A project command `.claude/commands/ping.md` sent as `"/ping 7"` expanded and
  ran. The replay shows `<command-name>/ping</command-name><command-args>7</command-args>`.
- `/context` runs locally: an `assistant` message with
  `model:"<synthetic>"`, a `context_usage` field and Markdown text, then
  `result` with `num_turns:0`.
- `initialize.commands` (55 entries here) is the composer's autocomplete source.
  `terminal_slash_commands` names those that only work in a terminal.

### 4.9 MCP

`--mcp-config '{"mcpServers":{"probe":{"command":…,"args":[…]}}}'` with
`--strict-mcp-config`: connected; tools named `mcp__probe__echo`; the model
loaded it with `ToolSearch` first; the call raised `can_use_tool`.

```json
→ {"subtype":"mcp_status"}
← {"mcpServers":[{"name":"probe","status":"connected","serverInfo":{…},"config":{"type":"stdio","command":"…","args":[…]},"scope":"dynamic","tools":[{"name":"echo","annotations":{}}]}]}
```

`config` is echoed in full, so do not log `mcp_status`; it can contain secrets
(INFERRED for `env` and headers). `mcp_toggle`, `mcp_reconnect` and
`mcp_set_servers` exist. DOCUMENTED.

### 4.10 Model, effort, permission mode

```json
→ {"subtype":"set_model","model":"sonnet"}                → success; next turn ran claude-sonnet-5
→ {"subtype":"apply_flag_settings","settings":{"effortLevel":"low"}}  → success
→ {"subtype":"set_permission_mode","mode":"acceptEdits"}  → {"mode":"acceptEdits"}
→ {"subtype":"get_settings"}  ← {"effective":{"effortLevel":"low"},"sources":[…],"applied":{"model":"claude-sonnet-5","effort":"low",…}}
← {"type":"user",…"content":"<local-command-stdout>Set model to `sonnet (claude-sonnet-5)`</local-command-stdout>","isReplay":true}
```

The account's `settings.json` was not modified by the probes (mtime unchanged).
Switching model mid-session lost the prompt cache: 31,760 tokens were re-written
on the first Sonnet turn and that turn cost about $0.13. Warn before switching
in a long chat.

### 4.11 Subagents

With `--forward-subagent-text`:

```json
← assistant tool_use "Agent" {description, subagent_type, prompt, run_in_background:false}
← system/task_started {task_id, tool_use_id, description, subagent_type, is_backgrounded, spawn_depth, task_type:"local_agent", prompt}
← user      {parent_tool_use_id:"toolu_…", subagent_type, task_description, message:{…prompt…}}
← system/task_progress {task_id, tool_use_id, description, last_tool_name}
← control_request can_use_tool          (the subagent's own tool, same channel)
← assistant {parent_tool_use_id:"toolu_…", …}
← system/task_updated {task_id, patch:{status:"completed", end_time}}
← system/task_notification {task_id, tool_use_id, status, output_file, summary}
← user tool_result for the Agent call
```

Group by `parent_tool_use_id`. Background shell commands also produce
`task_started` / `task_notification` with `task_type:"local_bash"`, and
`system/background_tasks_changed {tasks:[{task_id,task_type,description}]}`
gives the current list (empty when none). Background and nested subagents were
not tried.

### 4.12 Tool results, diffs, cost, usage

`user` events carry a structured `tool_use_result` beside the text:

```json
Bash  {"stdout":"","stderr":"","interrupted":false,"isImage":false,"noOutputExpected":true}
Write {"type":"create","filePath":"…","content":"one","structuredPatch":[],"originalFile":null,"userModified":false}
Edit  {"filePath":"…","oldString":"one","newString":"two","originalFile":"o…", …}
Read  {"type":"text","file":{"filePath":"…","content":"one","numLines":1,"startLine":1,"totalLines":1}}
```

That is enough to draw diffs. A diff **before** approval must be built from the
`can_use_tool` input plus the file on disk (INFERRED).

`result` keys: `type, subtype, is_error, api_error_status, result, stop_reason,
terminal_reason, num_turns, permission_denials[], errors[], queued_turn_count,
user_message_uuid(s), usage, modelUsage, total_cost_usd, duration_ms,
duration_api_ms, ttft_ms, ttft_stream_ms, time_to_request_ms,
first_content_frame_ms, request_sent_wall_ms, subagent_stats, fast_mode_*,
session_id, uuid`.

```json
"modelUsage":{"claude-haiku-4-5-20251001":{"inputTokens":908,"outputTokens":53,"cacheReadInputTokens":14629,
  "cacheCreationInputTokens":7654,"costUSD":0.0179,"contextWindow":200000,"maxOutputTokens":32000,"thinkingTokens":37,…}}
```

- `usage` is per turn. `total_cost_usd` and `modelUsage` accumulate over the
  process. A resumed process did not carry the earlier cost over (one sample).
- `get_context_usage` → `{categories[{name,tokens,color}], totalTokens,
  maxTokens, percentage, autoCompactThreshold, memoryFiles, mcpTools, …}`.
- `get_usage` → `{session:{total_cost_usd, model_usage,…}, subscription_type,
  rate_limits_available, rate_limits:{five_hour, seven_day:{utilization,
  resets_at,…}, limits, model_scoped[{display_name,utilization,resets_at}], …}, behaviors}`.
  This overlaps what `claude-usage-api.ts` gets by reading the token. It is an
  undocumented-for-raw-clients control request; if it holds up, Lazify could
  stop reading the token for Claude.
- `get_session_cost` → `{text:"Total cost: …"}`; `list_models` → `{models:[…]}`.
- UI gotcha: `get_usage.utilization` was a whole percent rounded up from
  `utilization_precise`, while `rate_limit_event` gives a two-decimal fraction,
  so the two sources can disagree by one point.

### 4.13 Errors and rate limits

| Case | stdout | Exit |
| --- | --- | --- |
| `--resume` unknown ID | `result` `error_during_execution`, `errors:["No conversation found with session ID: …"]`; same on stderr | 1 |
| `--session-id` already used | stderr `Error: Session ID … is already in use.` | 1 |
| Unknown model | `assistant` with `error:"model_not_found"`, then `result` **`subtype:"success"` with `is_error:true`**, `terminal_reason:"api_error"`, `api_error_status:404` | 1 |
| `--max-budget-usd` exceeded | `result` `error_max_budget_usd`, `terminal_reason:"budget_exhausted"`; later turns fail the same way | 1 |

Check `is_error`, never `subtype` alone.

```json
← {"type":"rate_limit_event","rate_limit_info":{"status":"allowed","resetsAt":<unix seconds>,"rateLimitType":"seven_day",
   "overageStatus":"<allowed|allowed_warning|rejected>","overageDisabledReason":"<reason>","isUsingOverage":false,
   "unifiedWindows":{"seven_day":{"utilization":<0-1>,"resetsAt":<unix seconds>}}}}
```

DOCUMENTED, not observed (`sdk.d.ts`): `status` also `allowed_warning |
rejected`; `rateLimitType` also `five_hour, seven_day_opus, seven_day_sonnet,
overage, …`; `errorCode:"credits_required"`. `assistant.error` also
`authentication_failed, oauth_org_not_allowed, account_on_hold,
verification_required, billing_error, rate_limit, overloaded, invalid_request,
server_error, max_output_tokens, cloud_credential_error, unknown`.
`system/api_retry {attempt, max_retries, retry_delay_ms, error_status, error}`,
`system/compact_boundary`, `system/session_state_changed
{state: idle|running|requires_action}` and elicitation requests also exist and
were not observed. **Newer than installed** (in SDK 0.3.358, absent from 0.3.267):
the `verification_required` error value and `api_retry.usage_limit`.

The parser must ignore unknown types and fields.

## 5. Moving one session between terminal and structured form

**Answer: yes, if exactly one process has the session at a time.** VERIFIED. The
rows below come from runs with auto-memory disabled
(`CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`) except the one marked. My first run left it
on, and the model answered recall questions from memory files, which hid lost
messages. Any future handoff test must disable it.

| Test | Result |
| --- | --- |
| `-p --session-id X` → interactive `--resume X` in a real PTY → `-p --resume X` | Same ID, one file, 56 records, 1 root, 0 missing parents, **0 branches**. All facts from all legs recalled. The terminal showed the earlier chat. |
| SIGKILL during a foreground tool call, then terminal, then structured (**first run, auto-memory on**; the branch check does not depend on it) | No branch. The terminal showed "Interrupted · What should Claude do instead?". |
| SIGKILL while a background shell command ran | No branch. On terminal resume the CLI **started a model turn by itself** to report the unfinished task. |
| SIGKILL while streaming, then `-p --resume` | No branch. The CLI added a meta user message "Continue from where you left off." and a synthetic "No response requested.". The partial reply was not in the file. |
| Two `-p` processes on X at once | **Branch.** A later resume had lost one side (`Stone: MISSING`). Neither process saw an error. |
| Interactive session live + `-p --resume` of it | **Branch.** A later resume had lost the `-p` side (`Bird: MISSING`). No warning. |

The docs agree: "If you resume the same session in two terminals or two
`claude -p` runs at the same time, both write to one transcript. When you resume
that session later, messages from one of them can be missing." (`sessions.md`)

**Resume picker.** A session **created** by `-p` did not appear in the
interactive `claude --resume` picker, even after it had terminal turns ("No
conversations found in this project"). A terminal-created session that later had
`-p` turns did appear (control). DOCUMENTED too. Lazify's own list reads the
files (`src/shared/lib/agents/agent-sessions.ts`), so chat sessions still show
in Lazify, but a user in an outside terminal needs the ID. Creating chat
sessions any other way was not tested.

### What ending the structured process does

| How it was ended | Observed on 2.1.267 (VERIFIED) |
| --- | --- |
| `closeStdin()` while idle | Exit 0 at once. |
| `closeStdin()` with a 60 s background Bash command running, stdout still read | Exit 0 after **5.8 s**; the task was reported `killed`/`stopped` and never finished. |
| Same command (15 s) with stdin left open | It finished; the CLI started a turn by itself and reported it. |
| SIGTERM while waiting on a permission prompt | Exit 143 in 0.56 s; a later `--resume` worked and started no turn by itself. |

The current docs say `-p` waits for a background command before exiting
(`headless.md`, "Background tasks at exit",
<https://code.claude.com/docs/en/headless>). That was not what 2.1.267 did, so
do not rely on either behaviour. The same page says background subagents and
workflows can hold the process for up to 10 minutes after stdin closes
(`CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS`; DOCUMENTED, not tested).

Also DOCUMENTED ("Stop a run with SIGTERM", same page): SIGTERM exits 143, leaves
the turn unfinished with no result, kills running Bash process trees and runs
`SessionEnd` hooks; to end the turn first, interrupt. `processRunner.kill()`
sends SIGTERM, then SIGKILL after 2 s
(`../chain-sdk/agent-docs/capabilities/process-runner/CONTRACT.md`, `handle.kill()`).
That is safe for the transcript (SIGKILL mid-turn did not branch it, above), but
2 s may cut off a slow `SessionEnd` hook.

### Switch procedure

1. Chat → terminal:
   a. If a turn or approval is pending, ask the user, then `interrupt` and wait
      for `result`.
   b. If `background_tasks_changed` last listed tasks, warn that switching stops
      them, and let the user wait or cancel.
   c. `closeStdin()` and await `exited` with a time limit (10 s is enough for the
      cases measured). On timeout call `kill()`, which resolves once the process
      tree is gone.
   d. Only then `openAgentTerminal(…, resumeSessionId, …, sameAccount)`.
2. Terminal → chat: end the CLI, await the exit, read history from the
   transcript, spawn `-p --resume`. Background work in the terminal session ends
   with it, and resume may start a turn to report that.
3. Keep a lock keyed by session ID across both views and the swarm.
4. Pass again on every resume: `--mcp-config`, `--settings`, `--add-dir`,
   `--plugin-dir`, tool allow/deny lists, permission mode, model. DOCUMENTED
   (<https://code.claude.com/docs/en/sessions>). `-p` does not restore the
   permission mode (except plan).
5. **Appended system prompt is frozen at the first request.** Resuming with a
   different `--append-system-prompt` kept the first text (VERIFIED: answered
   `M-ONE` after passing `M-TWO`), until compaction. This matters for lint guide
   text and swarm briefs on resume. `--system-prompt-snapshot off` disables it
   (DOCUMENTED, <https://code.claude.com/docs/en/cli-reference>).
6. A user can still resume the session from a terminal outside Lazify. Lazify
   cannot prevent that. It can warn when the transcript gains records it did not
   produce (records carry `entrypoint`: `sdk-cli` or `cli`).

## 6. Is this allowed with a subscription login?

Three separate questions. Quotes read 2026-12-25.

**a. May the user run their own signed-in CLI under a host app?** The legal page
says yes for sign-in: it does not "prevent an end user from signing in to the
unmodified Claude Code binary with their own Claude subscription, including
where a platform hosts Claude Code" under the stated conditions (binary
unmodified, no authentication method removed, no reselling or intermediating
usage). It also says running Claude Code in your product "requires agreeing to
our Commercial Terms of Service".
(<https://code.claude.com/docs/en/legal-and-compliance>)

The same page: "Advertised usage limits for Pro, Max, and Ultra plans assume
ordinary, individual usage of Claude Code and the Agent SDK."

**b. May a third party offer claude.ai login or limits?** No. Same page:
"Developers building products or services that interact with Claude's
capabilities, including those using the Agent SDK, should use API key
authentication … Anthropic does not permit third-party developers to offer
Claude.ai login into their own applications, or to route requests through Free,
Pro, Max, or Ultra plan credentials on behalf of their users. Moreover,
developers may not collect, store, or intermediate Claude.ai credentials or
session tokens". The Agent SDK overview repeats it: "Unless previously approved,
Anthropic does not allow third party developers to offer claude.ai login or rate
limits for their products". The legal page also says OAuth "is designed to
support ordinary use of Claude Code and other native Anthropic applications".

**Evidence on the other side.** The support article says, under the June 15, 2026
pause: "For now, nothing has changed: Claude Agent SDK, `claude -p`, and
third-party app usage still draw from your subscription limits." That treats
third-party apps using subscription limits as something that happens today. It is
a billing statement, not a permission, and it does not say which apps or
sign-in methods are allowed. So the two pages point different ways for (b).

**c. Does `-p` draw on the subscription?** Yes, today. "Nothing changes for your
plan: when you're signed in with your Claude plan, the Claude Agent SDK and
`claude -p` still draw from your subscription limits." A June 15, 2026 note says
a planned change was **paused**; an October 7, 2026 note adds API credits for
Max, Ultra and Team when used with an API key.
(<https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan>,
read through a fetch subagent)

**My reading (INFERRED, not legal advice).** Lazify spawning the user's own
installed CLI, where the user signs in through Anthropic's flow, fits (a) and is
what Lazify's terminal mode already does. Chat mode replaces Claude Code's own
interface with Lazify's and uses the programmatic path, which moves it toward
(b). Neither text settles it. Also relevant now, independent of chat mode:
Lazify's `claude-usage-api.ts` reads the OAuth token to call the usage API
(`src/features/agents/AGENTS.md:14`), which sits uneasily with "may not collect,
store, or intermediate … session tokens".

To reduce risk: never ship or modify the binary, never handle sign-in or tokens,
let API-key and provider users work unchanged, do not use Claude names or logos
as Lazify's own, and **ask Anthropic before shipping chat mode to others**. The
plan change being "paused", not cancelled, is a cost risk for subscribers.

## 7. Fitting Lazify and Chain

**processRunner covers the transport** (VERIFIED,
`../chain-sdk/agent-docs/capabilities/process-runner/CONTRACT.md`):
`keepStdinOpen`, `write()`, `closeStdin()`, `cwd`, `env`, process-group
`kill()`. Constraints:

- Output chunks are not lines. Buffer and split on `\n`.
- `env` only adds or overrides. It cannot unset. For the Default account Lazify
  sets nothing, so an app launched from inside a Claude session would pass
  `CLAUDECODE`, `CLAUDE_CODE_*` or `CLAUDE_CONFIG_DIR` on (INFERRED). Child-session
  markers can turn transcript saving off (`sessions.md`, errors reference). I
  stripped them in every probe.
- The app's quit kills the process. Resume by ID recovers (§5).
- Pass `withSessionPath(env)` (`src/platform/session-path.ts:8`) and the resolved
  binary from `getAgentDefinition`.

**Keep everything `openAgentTerminal` does** (`src/platform/agents.ts:274`): account
resolution, the resume owner's account, pinned session ID, `launchExtrasFor`,
lint `--settings` + `--append-system-prompt`, swarm lead extras, tags. A sibling
`openAgentChat` should share that preparation rather than copy it. Sources:
`prepareSessionLint` (`src/shared/lib/agents/session-lint.ts:98`, flags at `:133`),
`launchExtrasFor` (`launch-extras.ts:20`), `getAgentDefinition` and `resumeArgs`
(`agent-registry.ts:48`, `:71`), `accountEnvFor` (`accounts-store.ts:113`),
session ID pinning (`src/platform/agents.ts:292`).

**Lint hooks work.** A `PostToolUse` hook passed by `--settings` ran under `-p`,
its exit-2 stderr reached the model, and `--include-hook-events` emitted
`system/hook_started` and `system/hook_response {hook_name, output, stderr,
exit_code, outcome}`. VERIFIED.

**Folder trust.** `-p` shows no dialog and counts as accepted for several things:
project hooks, the settings `env` block and `.mcp.json` servers run in a folder
never trusted; project `permissions.allow` is not applied. DOCUMENTED
(<https://code.claude.com/docs/en/permissions>, "What runs before you trust a
folder"; <https://code.claude.com/docs/en/headless>).
`--help` adds that invalid settings files are silently ignored. Interactive
sessions default the trust dialog to **"No, exit"** (VERIFIED), relevant to
hidden terminal starts.

**`claudeFolderTrust` is not enough as a gate.** It returns "trusted" if *any*
ancestor was accepted (`src/shared/lib/agents/folder-trust.ts:11`, `:33`, `:41`).
The same docs page says that in a repository trust is keyed on the git root and
does **not** extend into a nested repository, where the terminal shows the dialog
again. So a repository cloned under a trusted folder would pass Lazify's check
and, under `-p`, run its hooks and `.mcp.json` servers with no prompt (INFERRED
from those two; not tested). Before chat mode relies on it, the check must be
git-root aware: find the nearest repository root and do not inherit trust from
above it (worktrees use the main checkout's root). Then show Lazify's own trust
step (`trustClaudeFolder`, `folder-trust.ts:23`).

**Accounts.** Probes ran with a non-default `CLAUDE_CONFIG_DIR`; auth,
transcripts, plans and memory all used it. A session must be resumed under the
account that holds its file (INFERRED from the location). Signing in happens in a
terminal, so chat mode needs a "open a terminal to sign in" path on
`authentication_failed`.

**Replacing PTY screen parsing:**

| Lazify today | Structured source |
| --- | --- |
| `AttentionDetector` waiting | pending `can_use_tool` (including question and plan) |
| Done notification | `result` with no queued message and an empty `background_tasks_changed` list; a later self-started turn can produce another `result` |
| Keep-awake busy | from `command_lifecycle started` to `result`, plus background tasks |
| Autopilot answering | answer `can_use_tool` directly from the same policy, on structured input instead of screen text |
| Format after turn, activity watcher | `result`; the transcript watcher keeps working |
| Swarm `agent_send` / screen reading | send a `user` message / read events (a design of its own; chat sessions are not PTY runs, so current swarm tools would not see them — INFERRED) |

## 8. What is stable and what is not

| Part | Status |
| --- | --- |
| `--input-format/--output-format stream-json`, `--include-partial-messages`, `--replay-user-messages`, `--session-id`, `--resume`, `--permission-prompts`, MCP `--permission-prompt-tool` | Documented flags |
| Message types (`SDKMessage`) | Documented for the SDK, in the TypeScript reference and `sdk.d.ts` |
| `control_request` / `control_response` envelope, subtype list, `--permission-prompt-tool stdio`, `--thinking-display` (all present in SDK 0.3.267) | **Undocumented for direct clients.** The TS reference mentions "a client that drives the CLI's control protocol directly" and "if you parse the wire protocol yourself", but gives no specification |
| Transcript JSONL format | Internal; no stability promise found |

Mitigations: check `capabilities` and `claude_code_version`; ignore unknown
input; fixtures recorded from real runs; a clear "open in terminal instead"
fallback. Docs describe features newer than 2.1.267 (for example
`pending_permission_requests` needs 2.1.268, absent here), so set and test a
minimum version.

## 9. Candidate Chain request (describe only)

**Need:** long-running piped processes that survive a webview reload.

The `terminal` capability has `list()`, `label`/`metadata`, a sequence-numbered
backlog and gap-free `attach()`. `processRunner`'s contract has none of these
(VERIFIED by reading both). After a reload the page has no handle: the Claude
process would keep running until quit, and resuming its session would create a
second writer (INFERRED; not tested in the app).

Lazify needs: list the processes it started with its own metadata; reattach to
stdout with no gap or duplicate; write, close stdin and kill by ID; learn the
exit of one that ended while the page was away; output kept while detached.

Alternatives weighed:

- **Kill all chat processes on page load and resume by ID.** Simple, but Lazify
  cannot kill what it cannot list, and it loses a running turn and pending
  approval.
- **Run `claude` inside the `terminal` capability.** A PTY adds echo, line
  wrapping and control sequences to a JSON stream. Rejected.
- **A Node relay process that holds the CLI.** Still needs reattachment.

Whether reload matters in packaged use (as opposed to development) is a question
for the lead.

## 10. Agent SDK compared

| | Direct protocol | Agent SDK |
| --- | --- | --- |
| Runs in | webview + processRunner | Node ≥ 18 bundle under `node/`, like the formatter (`src/platform/formatting.ts:58`) |
| API | undocumented control channel | documented: `query()`, `canUseTool`, `interrupt()`, `setModel()` |
| Extra IPC | none | our own protocol between webview and Node |
| CLI | user's install | bundled per platform (`…-darwin-arm64` unpacks to about 200 MB at 0.3.267, 340 MB at 0.3.358) or `pathToClaudeCodeExecutable` |
| SDK itself | — | about 4.9 MB unpacked (0.3.267); peers `@anthropic-ai/sdk`, `@modelcontextprotocol/sdk`, `zod` (the docs say the root entry inlines the last two) |
| Licence | — | "All rights reserved", subject to Anthropic's legal agreements |
| Version skew | parser vs user's CLI | SDK vs user's CLI |
| Policy wording | "platform hosts the unmodified binary" | legal page points SDK-built products to API keys |

SDK facts: <https://code.claude.com/docs/en/agent-sdk/typescript>.

Use `sdk.d.ts` (0.3.267) as the reference when writing our types. Do not copy it in.

## 11. Transcript tailing compared

The JSONL has, per record: `uuid, parentUuid, sessionId, timestamp, cwd,
gitBranch, entrypoint, version, isSidechain, isMeta, message` plus
`toolUseResult`, `permissionMode`, `effort`, `error`. Types seen:
`user, assistant, system/{local_command,turn_duration}, attachment/*` (many),
`ai-title, last-prompt, queue-operation, mode, permission-mode, cost-state,
file-history-snapshot, atis-latch`.

Missing compared with the stream: partial text, permission requests,
`result`/cost per turn, rate-limit events, `system/init`. A killed reply's
partial text is lost.

Use it for: loading history when a chat opens, listing sessions, showing a
terminal session read-only in chat style, and noticing outside writers. Filter
`isMeta`, `isSidechain`, synthetic and attachment records, and follow
`parentUuid` from the newest leaf, not file order, so branches do not interleave.

## 12. Open questions and risks

Questions:

1. Will Anthropic confirm that a local app may present its own chat UI over a
   user's subscription-authenticated CLI?
2. Is a webview-reload Chain request worth it for v1?
3. Which minimum CLI version does chat mode require?
4. Should idle chat processes be shut down (267 MB each), and after how long?
5. How do chat sessions join the swarm, which is built on PTY runs?
6. Not tested: PDF input, `/compact`, `/clear`, a skill run, HTTP MCP (the
   swarm server), multi-select questions, background or nested subagents, a real
   rate-limit rejection, auto and bypass modes, a second account, Windows/Linux,
   very long sessions and the "Resume this conversation?" dialog, and closing stdin with a background
   subagent running.

Risks: protocol changes in a CLI update; policy or billing change for `-p`;
two writers from outside Lazify; untrusted project config running under `-p`;
"Always allow" silently editing project settings; secrets in `mcp_status` or
`initialize.account` reaching logs.

## 13. How this was probed, and what it left behind

A Python harness (outside the repo) spawned the absolute CLI path in new folders
under `$TMPDIR`, with `CLAUDECODE`, `CLAUDE_CODE_*`, `CLAUDE_EFFORT`,
`CLAUDE_PID` and `LAZIFY_*` removed and `CLAUDE_CONFIG_DIR` kept. Most runs used
Haiku (some Sonnet), `--strict-mcp-config`, `--setting-sources project,local`,
manual mode and a budget cap. No sign-in or sign-out, no credential file opened
for content, no existing session touched. Total spend was not summed.

Leftovers, all from the probes, **not deleted** because they are outside the
project:

- In the account's config folder: `projects/*ccprobe-*` (36 folders of
  transcripts and memory notes when counted) and two plan files,
  `plans/plan-to-create-an-robust-horizon.md` and
  `plans/plan-to-create-an-glowing-milner.md`.
- In that account's `.claude.json`: trust entries for `ccprobe-*` folders (7 when
  counted).
- `ccprobe-*`, `cc-sdk.*`, `cc-sdk267.*` and `cc-docs.*` folders under `$TMPDIR`.
- Harness and redacted logs in the session scratchpad.

## 14. Sources

Short doc names in the text (`headless.md`, `sessions.md`, …) are these pages:

- <https://code.claude.com/docs/en/legal-and-compliance>
- <https://code.claude.com/docs/en/headless>
- <https://code.claude.com/docs/en/cli-reference>
- <https://code.claude.com/docs/en/sessions>
- <https://code.claude.com/docs/en/permissions>
- <https://code.claude.com/docs/en/authentication>
- <https://code.claude.com/docs/en/agent-sdk/overview>
- <https://code.claude.com/docs/en/agent-sdk/typescript>
- <https://code.claude.com/docs/en/agent-sdk/user-input>
- <https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode>
- <https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan>
- `claude --help` (2.1.267); `sdk.d.ts`, `sdk.mjs` (0.3.267; 0.3.358 for comparison)
- `src/platform/agents.ts:139-155,274,292`, `src/platform/terminal.ts:86`,
  `src/platform/{command-runner,session-path,formatting}.ts`,
  `src/shared/lib/agents/agent-sessions.ts:113,143`,
  `src/shared/lib/agents/{agent-registry,accounts-store,agent-sessions,session-lint,folder-trust,launch-extras}.ts`
- `../chain-sdk/agent-docs/capabilities/{process-runner,terminal}/CONTRACT.md`

## 15. Re-check on CLI 2.1.358

Lazify sessions on this machine run `/Users/anuboost/.local/bin/claude`
(**2.1.358**). §1–§14 were probed on the nvm install (2.1.267). The core probes
were re-run on 2.1.358 by absolute path: Haiku (`claude-haiku-5-5`), a budget cap
on the `-p` runs, a new throwaway folder, auto-memory disabled, permission mode
`manual`, same account.

**Verdict: every core behaviour below matched. No change to the recommendation.**

### Identical (VERIFIED on 2.1.358)

| Probe | Result |
| --- | --- |
| Turns over one process with partial messages | `ALPHA` then `BETA` (and three more turns) on one `-p` stream-json process, `stream_event` deltas present, one `result` per turn. Exit 0 on `closeStdin()`. |
| `can_use_tool` allow | Same `control_request` fields; allow with `updatedInput` ran the command and the file appeared. |
| `can_use_tool` deny | The deny message became an `is_error` tool result, the call was listed in `permission_denials`, the file was not created. |
| `AskUserQuestion` | Arrived as `can_use_tool` with `requires_user_interaction`; answering through `updatedInput.answers` gave the chosen answer to the model. |
| Interrupt during streaming | `{"still_queued":[]}`, `[Request interrupted by user]`, `result` with `error_during_execution` / `aborted_streaming`; the next turn worked. |
| `-p --session-id X` → interactive `--resume X` in a PTY → `-p --resume X` | Same ID in every leg, both facts recalled, earlier chat visible in the terminal, 1 root, 0 missing parents, **0 branches**, records from `sdk-cli` and `cli`. |

The interactive leg showed the folder trust dialog in the never-trusted folder,
while the `-p` legs ran there without one.

### Changed

No message type appeared or disappeared between the 2.1.267 and 2.1.358 core
runs. The differences are added fields and capabilities (seen, not exercised):

| Where | Added in 2.1.358 |
| --- | --- |
| `initialize` response | `claude_code_version`, `capabilities`, `work_in_flight`, `sandbox_enabled` and other settings fields; `pending_permission_requests` and `pending_user_dialog_requests` beside the response |
| `system/init` | `original_cwd`, `additional_directories`, `view_mode`, `served_by_anthropic`, `user_message_uuids`, others |
| `result` | `tool_calls`, `result_index`, `begun_message_ids`, `credential_expires_at`, `safety_stops`, `model_usage_since_last_result`, first-request token counts |
| `stream_event` | `api_message_id`, `abandoned_blocks`, `owed_rows`, `thinking_display` |
| `assistant` | `aborted`, `thinking_display`, `thinking_duration_ms` |
| `rate_limit_event` | `usageScopes` |
| `capabilities` | includes `interrupt_send_now_v1`, `interrupt_requeue_taken_v1`, `ask_user_question_unanswered_v1`, `mcp_read_resource_v1` |

Some messages also gained `written_at`, and `command_lifecycle` gained `idle`.

Fields missing from the new logs are **not** version changes (VERIFIED against
the 2.1.267 logs). `system/init.memory_paths` is absent whenever auto-memory is
disabled, on both versions. `permissionMode` on `system/status` appeared only
after a permission mode change, and `context_usage` / `local_command_source` on
`assistant` only after `/context`; neither was re-run.

One behaviour to handle: interrupting after text had started streaming produced
an `assistant` message holding the partial text (`"1"`) with `aborted: true`,
before the interrupt marker. The UI can keep that partial message and mark it
stopped by that field. The field was not seen in the 2.1.267 logs, but the
earlier probe interrupted during thinking, so it had no text to show (INFERRED
that timing, not the version, explains the missing partial message).

### Not re-run on 2.1.358

Interrupt during a running tool or a pending approval, queued messages, plan mode,
images, slash commands, MCP, model/effort switching, subagents, errors, SIGTERM
and SIGKILL cases, closing stdin with background tasks, concurrent writers
(branching), and the frozen appended system prompt. Those results remain
2.1.267 evidence. Keep the switch procedure in §5 as written.

### Minimum version

**Recommend requiring 2.1.358 or newer.** It is what Lazify runs, it is verified
here, and it returns `pending_permission_requests` on `initialize`, which §8
notes is missing before 2.1.268. The core protocol also passed on 2.1.267, so
that is the lowest version with evidence if the floor must be lower; versions
between the two were not tested. The cost of this floor: anyone even slightly
behind gets the terminal fallback until they update. To enforce it:

- Check the binary Lazify is about to start, by the path it will actually spawn.
  Two versions are installed here, so `PATH` order decides which one runs.
- Check with `claude --version` before spawning, or `claude_code_version` in
  `system/init`. The `initialize` response carries it on 2.1.358 but not 2.1.267.
- Below the floor, offer "open in terminal instead".

This run added more probe leftovers of the kinds listed in §13 (a
`ccprobe-v358-*` folder, its transcripts and a trust entry). Nothing from either
run was deleted.
