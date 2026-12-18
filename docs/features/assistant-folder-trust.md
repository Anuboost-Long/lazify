# Assistant folder trust

Status: planned, then built in the same session (see "What shipped" at the end).
Extends `ai-assistance-mode.md` (hidden assistant) and `agent-accounts.md`.

## Why

The assistant starts hidden. Claude refuses to run in a folder its account has
not trusted and exits at a trust dialog nobody can see; the panel then
reappears stopped (the "Claude didn't start because this folder isn't trusted"
screenshot). Trust is the user's own safety decision, so Lazify does not write
it for them. It asks, in its own window, before starting.

## Behaviour

- Before starting a **new** Claude assistant, Lazify reads whether the account
  that will run it has trusted the project folder.
  - Default account: `~/.claude.json`. Other accounts:
    `<app data>/agent-accounts/<id>/claude/.claude.json`.
  - Trusted means `projects[<path or any parent folder>].hasTrustDialogAccepted`
    is `true`.
  - A missing file is **not trusted** (Claude has not run there yet). A file that
    cannot be parsed is **unknown**, and unknown never blocks: the assistant
    starts as before.
- Not trusted: the start bar shows "<Agent> hasn't trusted <project> yet. Open
  it so you can answer once?" with **Open and trust** and **Cancel**.
  - **Open and trust** starts the assistant with its panel visible, so Claude's
    own trust dialog can be answered. That session stays visible; later starts,
    once trusted, are hidden.
  - **Cancel** starts nothing.
- Trusted or unknown: starts hidden as before.
- Codex and promoting an open session are not checked (Codex keeps trust in
  its own `config.toml`; a promoted session is already running).

## Design

- `src/shared/lib/agents/folder-trust.ts`: `claudeFolderTrust(accountId, projectPath)`
  returning `"trusted" | "untrusted" | "unknown"`. Uses `agentHomes("claude")`
  for the folder, so the path layout stays in `accounts-store.ts`.
- `Leader.revealed` (set by `leadLaunch(agentId, true, true)`) makes the
  monitor keep the panel visible.
- `use-start-assistant.ts` runs the check and exposes `trustPrompt`,
  `confirmTrust()` and `dismissTrust()`; `StartPill` renders the prompt.
- Strings: `agents.assistant_trust_ask`, `agents.assistant_trust_open`
  (en, cn, kh). Cancel reuses the existing shared label.

## Chain SDK

None needed: reading a file uses `@/platform/folders`, already in use.

## Acceptance criteria

1. Untrusted folder: no session starts; the prompt names the agent and project.
2. Open and trust: the assistant starts with a visible panel.
3. Cancel: nothing starts and the prompt closes.
4. Trusted or unreadable: starts hidden, no prompt.
5. A parent folder marked trusted counts.
6. Typecheck and covering tests pass.

## What shipped

- `src/shared/lib/agents/folder-trust.ts`: `claudeFolderTrust(accountId, projectPath)`.
  Verified against real files on this machine: Default reads `~/.claude.json`,
  an account reads `<account folder>/.claude.json` (the AMN account showed the
  folder as trusted after the user answered the dialog once).
- `Leader.revealed`, set by `leadLaunch(agentId, true, true)`; `use-monitor-panels.ts`
  hides an assistant panel only when it is not revealed and has not exited.
- `use-start-assistant.ts`: for a new Claude assistant (not a promoted session)
  it checks the active account first; `untrusted` sets `untrusted` and starts
  nothing. `confirmTrust()` starts it revealed; `dismissTrust()` closes the prompt.
- `AssistantPill.tsx`: `PillFrame` takes a `prompt`; `StartPill` shows the
  question with **Open and trust** and **Cancel** (`LabelButton`).
- Strings `assistant_trust_ask` and `assistant_trust_open` in en, cn, kh.
- Tests: `tests/shared/lib/agents/folder-trust.test.ts`.

Differs from the plan: the check uses the account **last chosen in the picker**
(`listAgentAccounts().activeId`), which is what `openAgentTerminal` uses when no
account is passed. A revealed assistant stays visible for that session.

Unverified: the prompt on screen, a real untrusted start, Chinese and Khmer text.

## How to change it

- To trust silently instead of asking, write the flag in `folder-trust.ts`; it
  was left out on purpose (trust is the user's decision).
- To check Codex too, add its `config.toml` trust format beside the Claude reader.

