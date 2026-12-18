# Agent handoff across accounts (and agents that can message each other)

Status: handoff built (manual action and `agent_handoff` tool), not tried in the
running app. Peers (`peers_list`, `peer_read`, `peer_send`) are not built.
Suggesting a handoff when a session stops on a limit is not built.

## Goal

When one account runs out of allowance, continue the same work on another
account with the same memory. A session on account A is handed to account B (or
to the other agent) and carries on from where it stopped. Agents can also see
and message each other so a handoff can be done by an agent, not only by hand.

Not the goal: reaching sessions started in a plain terminal outside Lazify
(Claude Code limits what it shows across logins; Lazify cannot change that).

## What exists

- Resume: `resumeArgs` in `shared/lib/agents/agent-registry.ts` gives
  `claude --resume <id>` and `codex resume <id>`. Resuming starts the session
  under the account that **owns the transcript** (`listAccountSessions`).
- Account folders live under `<app data>/agent-accounts/<account>/<agent>`,
  which the app can write. Default's folders (`~/.claude/projects`,
  `~/.codex/sessions`) are **read-only** in `package.json` `chain.readOnlyFolders`.
- Limit detection: `rate-limit.ts`, `agent-limits-store.ts`, usage readers.
- The assistant already sees every open session across accounts (`agents_overview`)
  and can start or message one (`agent_start`, `agent_send`).

## Two ways to hand off

**A. Carry the transcript (same agent, real memory).** Copy the session's
transcript into the target account's folder, then resume it there. The new
account has the whole conversation, not a summary. Needs a writable target, so
the target must be a named account, never Default. How the transcript file is
named and where it must sit (Claude keys it by project path) has to be checked
against a real session before building; **not verified**.

**B. Carry a brief (any agent).** Start a fresh session on the target account or
agent with a first prompt built from the old session: the original task, the
last turns, files it changed (from git status), and what was left. Works from
Claude to Codex and back, and into Default. Less exact than A.

Order: try A when both sides are the same agent and the target is a named
account; otherwise B. The user is told which one was used.

## Trigger

1. **Manual:** a "Continue on another account" action in the agent panel menu.
   Picks the target (accounts with allowance left shown first) and the agent.
2. **Suggested:** when a session stops on a limit, Lazify offers that action with
   the best account already chosen. It never switches on its own.
3. **By the assistant or a peer agent:** an `agent_handoff` tool (session,
   target account, optional agent), approval-gated like `agent_start`.

The old session is left open and untouched. Nothing is deleted or moved.

## Agents that talk to each other

Peers, as designed earlier: a Lazify-launched session with its own token and three
tools, `peers_list`, `peer_read`, `peer_send`, built on the assistant's session
code. Off by default. Every `peer_send` asks the user, runs the destructive-text
check, is rate limited (about 6 a minute per sender), and arrives marked
`[Lazify peer: <title>, <account>]` with a note that it is data, not an order
from the user. Peers talk only to open sessions and cannot start new ones.

## Safety

- Tokens and credentials are never read or copied: only the conversation
  transcript moves. The brief is redacted with the existing secret redaction.
- The handoff and every peer message ask the user first.
- A handoff never overwrites a transcript already in the target; a conflict
  creates a new session id.
- Writes only go under the app's own account folders.

## Acceptance

- A Claude session on account A is continued on account B: B answers using what
  was said on A, without being told again.
- The same from Claude to Codex through a brief.
- Default as the target works through a brief and says so.
- A limit stop shows the suggestion; nothing switches without a click.
- Two peers on different accounts list each other and a message arrives after
  approval; destructive text asks even in an allowed project; the rate limit holds.
- Existing resume, accounts, lead and assistant tests pass.

## Open questions

- Is the transcript copy (A) accepted by Claude and Codex under another config
  dir? Test first with a throwaway session before any UI.
- How much of a long transcript goes into a brief (proposal: last 20 turns).

## Chain SDK

None expected. Transcript reads and writes use `desktop.folders`; if copying
across the read-only grant needs something new, that becomes a request.

## Build contract (first slice: handoff only; peers come later)

Verified by hand for Claude: copying
`<home>/projects/<project path with every / and . replaced by ->/<sessionId>.jsonl`
into a named account's claude home and running `claude --resume <sessionId>`
under that account loads the whole conversation (a code word told on one account
was recalled on another). Copying for Codex is not verified: Codex always uses a brief.

Owner `src/shared/lib/agents/handoff/handoff.ts`:

```ts
export type HandoffInput = { agentId: string; sessionId: string; projectPath: string; fromAccountId: string; toAccountId: string; toAgentId: string };
export type HandoffResult =
  | { method: "transcript"; agentId: string; sessionId: string; accountId: string }
  | { method: "brief"; agentId: string; accountId: string; prompt: string };
export async function prepareHandoff(input: HandoffInput): Promise<HandoffResult>;
```

- Transcript method only when `agentId === toAgentId === "claude"`, `toAccountId`
  is not `default` (its folders are read-only) and the destination file does not
  exist. Never overwrite; otherwise fall back to a brief.
- Brief: first user message as the original task, last 20 user/assistant turns
  as plain text, no tool output, secrets redacted with
  `lib/app-control/snapshot/redact.ts`.
- Homes come from `agentHomes()` in `accounts-store.ts`; files through
  `src/platform/folders.ts`. Only the conversation moves, never tokens.
- Starting the new session: transcript = open under `toAccountId` with
  `resumeArgs(agentId, sessionId)`; brief = open a fresh `toAgentId` session under
  `toAccountId` and paste the prompt.

Workers: Core (`shared/lib/agents/handoff` + its tests), Assistant tool
(`lib/assistant/handoff`, tool `agent_handoff`), Panel UI
(`components/handoff`, panel menu item "Continue on another account").

## What shipped (handoff slice)

- `shared/lib/agents/handoff/handoff.ts`: `prepareHandoff`; transcript copy for
  Claude to a named account (atomic, never overwrites), brief otherwise.
- Panel: `components/handoff/HandoffMenu.tsx`, shown in the header of a Claude or
  Codex panel that has a session id; `continue-session.ts` opens the new session.
- Assistant: `agent_handoff` in `lib/assistant/handoff/`. It always asks the user
  (`requestApproval`, not the assistant's pre-approval) **before** anything is
  copied. `SessionPort.start` gained `resumeSessionId`; `SessionInfo` gained `sessionId`.
- Not verified live: the picker, the resume in the real app, and Codex briefs.
