# Codex as swarm lead: probe findings

Research for the "Codex lead and swarm guardrails" work, run on 2026-12-23. No
source was changed. **Observed** means seen in a run or a file. **Inferred**
means concluded from observations. **Secondary** means a web summary.

## Summary

1. The conflict is real. A thread that a shared daemon still holds can't be
   opened by a Codex that runs its own server (`-c` flags or `--no-daemon`).
2. Codex does **not** fork by itself. It shows "This conversation is open in
   another app" with `r retry` and `f fork`. Any `f` typed or injected into that
   screen forks. `r` retries.
3. `--no-daemon` on the **resume** does not help. It helps only if the session
   that created the thread also ran with it (or with the lead's `-c` flags).
4. The daemon lets an idle thread go about a minute after its last turn ends.
   After that the same `resume` keeps the same id.
5. `-c agents.enabled=false` removes Codex's built-in subagents.
6. In the 14:42 swarm, all six workers went to the AMN account, which has no
   Codex login.

## Method

- `codex-cli 0.179.0`. Each case had its own throwaway `HOME` and `CODEX_HOME`
  under `/tmp/cxp.*`, a scratch git repo, a local fake Responses provider and a
  stub `lazify-swarm` MCP server. No account was used for any model request.
- The real TUI ran in a PTY. "Kill" is SIGTERM to the process group, or SIGKILL
  where stated. Chain's `terminal.kill` sends SIGTERM, then SIGKILL.
- A fresh home auto-started its own 0.179.0 daemon, which outlived the TUI.
- The user's Default and ccgp daemons were not touched.
- My first `codex --version`, `--help` and `features list` calls ran without
  `CODEX_HOME`, so they used the Default home. They made no model request.

`LEAD` below is the non-assistant `-c` set from `LEAD_WIRING.codex`
(`swarm-server.ts`): the MCP url and token variable,
`shell_environment_policy.ignore_default_excludes=false` and
`features.shell_snapshot=false`. The assistant-only flags were not tested.

## Resume matrix (observed)

"Idle" means killed after a finished turn. "Mid" means killed while a reply was
streaming. Resume was about 3 s after the kill unless stated.

| Start | Resume | Idle | Mid | Result |
| --- | --- | --- | --- | --- |
| plain `codex` (daemon) | `codex resume <id> LEAD` (a) | conflict | conflict | dialog |
| plain `codex` | `codex resume <id> --no-daemon` (b) | conflict | conflict; forked when the harness typed into the dialog | dialog |
| plain `codex` | `codex --no-daemon resume <id> LEAD` | not run | conflict | dialog |
| plain `codex` | `codex resume <id>` (control) | same id | same id | reattaches to the daemon |
| `codex LEAD` (no daemon starts) | `codex resume <id> LEAD` | same id | same id | no conflict |
| `codex --no-daemon LEAD` | `codex --no-daemon resume <id> LEAD` (c) | same id | same id | no conflict |
| `codex --no-daemon`, another session's daemon running | `codex resume <id> --no-daemon LEAD -c agents.enabled=false` | same id | same id | no conflict |

SIGKILL gave the same results where tried: (a) idle and mid, `LEAD` to `LEAD`
mid, (c) mid, and plain to plain mid.

### The dialog, and when the fork happens

- With no key pressed there was still one rollout and no conflict log line.
- `r` logged `session_init: failed to initialize thread persistence:
  thread-store conflict: thread <id> already has an active writer`, with no fork.
- `f` logged the same line and wrote a second rollout with `forked_from_id` set
  to the original ("Thread forked from ... Fork created").
- The user's lead rollout `2026-12-22T10-29-03` has `forked_from_id` pointing at
  the 10:17:52 session. That fits this path (inferred; the key press isn't
  recorded).

### How long the daemon holds the thread

- Idle kill: pressing `r` every 7 s, it first succeeded 67 s after the kill, with
  the same id. A resume 100 s after the kill showed no dialog.
- Mid-turn kill: `r` first succeeded 116 s after the kill. The daemon kept
  running the old turn to completion after **both** SIGTERM and SIGKILL
  (`task_complete`, no `turn_aborted`). That turn had about 43 s left, so the
  hold is again about 70 s after the turn ends. A long real turn holds it longer.

### Why the lead's flags matter

- With `LEAD` flags, or any one of the MCP, environment-policy or
  `agents.enabled` overrides, a fresh home started no daemon.
- `features.shell_snapshot=false` alone did start one, then stopped on "This
  session requires shell_snapshot to be disabled" (restart daemon, run without
  it, or cancel).
- `--remote unix://` with `LEAD` hits that same prompt. Pushing the lead through
  the daemon is not a way out.

So a lead restarted from a lead is safe. Those runs had no daemon in their home;
with one already running, as on the user's machine, only the `--no-daemon` start
and resume was run, so plain lead-to-lead safety there is inferred. The conflict appears when the thread was
created by a session without `-c` flags, which uses the daemon, and is then
resumed as a lead (inferred from the matrix).

## Older Codex and `--no-daemon`

- `codex-cli 0.153.4`, installed under nvm's Node 18, rejects it:
  `error: unexpected argument '--no-daemon' found`, and `--help` doesn't list it.
  0.179.0 rejects unknown flags the same way (exit 2).
- Secondary: the flag comes from openai/codex PR #46088 and was announced with
  0.167.0; the daemon has been on by default since 0.157.0.
  [Changelog](https://learn.chatgpt.com/docs/changelog),
  [daemon write-up](https://www.developersdigest.tech/blog/codex-cli-background-daemon-auto-start-disable-2026).
- **Safe fallback:** pass `--no-daemon` only when `codex resume --help` contains
  it. Otherwise pass nothing. This only avoids a startup error: by the versions
  above, releases from about 0.157.0 until the flag arrived have the daemon and
  no way to opt out with it, so the conflict can still happen there.
- **Not a fallback:** `-c features.daemon_auto_start=false`. With a daemon
  already running it still showed the dialog. 0.179.0 also rejects unknown
  `features.*` keys passed with `-c` (`unknown configuration field`), so feature
  overrides are version-sensitive. 0.153.4 ignored an unknown one.

## Built-in subagents

Model `gpt-6.3-astra`, checked from the tool list the fake provider received.

| Override | `collaboration.spawn_agent` |
| --- | --- |
| none | present |
| `features.multi_agent=false` | present |
| `features.multi_agent_v2=false` or `.enabled=false` | present |
| `agents.max_concurrent_threads_per_session=1` | present |
| **`agents.enabled=false`** | **gone** (also `list_agent_models`) |

- The `lazify-swarm` MCP tools stay.
- 0.153.4 also honours it.
- On a resumed thread that started with subagents, the old tool list stays in
  history and Codex appends "The following namespaces are no longer available
  ... collaboration".

## What to change (recommendation)

1. In `LEAD_WIRING.codex`, always add `-c`, `agents.enabled=false`.
2. Start **every** Lazify Codex session with `--no-daemon` when supported, not
   only leads, in `openAgentTerminal` (`src/platform/agents.ts`). Both
   `codex resume <id> --no-daemon ...` and `codex --no-daemon resume <id> ...`
   work. Adding it only to the lead changes nothing for conflicts.
3. Threads still held by a daemon (started before this change, or outside
   Lazify) need handling. Wait about a minute after the last turn and press `r`,
   or show the user that message.
4. **Don't write into a Codex lead's terminal until its session is up.**
   `tellLeader` in `swarm-server.ts` writes free text; on the dialog an `f` in it
   would fork.

Not tested: what `--no-daemon` removes from `codex agents` or `codex queue`; a
0.180.0 daemon (the ccgp account's daemon is 0.180.0 while the CLI is 0.179.0);
the assistant flags.

## The 2026-12-22 swarms

Lead rollout `2026-12-22T10-29-03` (ccgp). Times are local. All four
`swarm_start` calls asked for `agentId: "codex"` and **none passed `account`**,
so each used whatever the account picker had selected
(`openAgentTerminal`: `listAgentAccounts().activeId`).

| `swarm_start` | Workers | Account they ran under | Outcome |
| --- | --- | --- | --- |
| 10:44 | 3 | ccgp | one reported completion, two were flagged quiet at 10:51 without reporting; all three rollouts show a finished turn |
| 14:28 | 3 | **Default** | all reported completion |
| 14:37 | 6 | **Default** | all six rollouts finished a turn |
| 14:42 | 6 | **AMN** | all six "ended with a failure" |

For 10:44, 14:28 and 14:37 the account is inferred from which account folder
holds new rollouts matching the worker count and start time. For the two Default
swarms their working folder also matches the lead's.

Evidence for 14:42 (observed):

- `agent-accounts/amn/codex` has no `auth.json` and no `sessions` folder.
- Its log database has five new processes at 14:42:23, three of which logged a
  warning from `account/login/start` at 14:42:26.
- The lead's read of a worker showed Codex's sign-in screen.
- The picker's `activeId` is `amn` now.

So AMN was not requested; it was resolved as the active account (inferred). The
lead read the sign-in screen at 14:42:46 and switched to Codex's built-in
subagents: three `thread_spawn` rollouts under ccgp at 14:42:52 to 14:43:00. The
failure notice for the six workers arrived after that, at 14:43:19.

Implications: a sign-in check before approval would have refused the 14:42
swarm. Two swarms ran on the Default account without anyone naming it.
