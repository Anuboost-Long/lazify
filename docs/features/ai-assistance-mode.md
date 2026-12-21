# AI assistance mode

Status: voice input, the global assistant pill and its shortcuts are built; real-microphone behaviour and the pill on screen are unverified.

## The assistant pill

One pill on every page (mounted by `AppShell`, fixed, `z-40`, below modals).
It replaces the old card on the Agents page.

- **Handle:** the Lazify logo. Drag it, or nudge with the arrow keys. The
  position is saved in `localStorage` and clamped to the window. First open: the
  bottom centre.
- **No assistant yet:** a choice field (an agent that can lead, or an open
  session to make the lead) opening the shared menu, and a play button to start.
  Starting turns swarm access on first. It starts in the project of the current
  Agents page, otherwise the first synced project. A failure is a short line
  above the pill.
- **Live assistant:** a text field with a send button, and a microphone button.
  Type and press Enter, or turn the microphone on. The microphone is
  hands-free: when you pause for 1.2 s the phrase is transcribed and sent, then
  it keeps listening. A phrase that finishes transcribing after you turned the
  microphone off is put in the text field to edit, not sent.
- **Hide:** the minus button, or the shortcut. Hiding closes the microphone
  (the live part unmounts). The choice is remembered.
- **Shortcuts** (changeable in Settings, Keyboard): **Mod+J** shows or hides the
  assistant and, when shown, focuses the text field; **Mod+Shift+J** mutes or
  unmutes the microphone.
- A real failure (microphone refused, busy engine, missing lead) stops
  listening and says why. "Nothing heard" restarts quietly. A typed message to a
  lead that is gone keeps the text and says so.
- Target is the lead itself (`leaderFor` + `isCurrentLeader`), so it works before
  the lead has started any swarm. A lead that exits or is replaced fails closed.
  The assistant is the most recently launched live lead.
- Because nothing is confirmed before sending, misheard text goes straight to
  the lead. `swarm_start` and message approvals still gate everything it does.
- Silence detection is `src/platform/speech-gate.ts` (level threshold, 300 ms
  minimum speech, 20 s wait before a silent clip is dropped and restarted).
  Speech while a phrase is being transcribed is not captured (file-based
  engine); the gap is short for brief phrases.
- Hold-to-talk (`AssistantVoice`, `VoiceControl`) is unused for now.

Not verified live: the pill on screen, the shortcuts in the running app, the
real microphone.

## Intent

The user talks to a default assistant agent (Claude or Codex) through the
microphone. The assistant turns what was said into scoped tasks and sends them
to agent panels in Live Monitor, which already run swarms. The user stays in
control of what starts: existing approval dialogs still gate every start and
message.

## How it fits what exists

- **Assistant = a leader.** `swarm-leadership.md` already launches a lead
  agent with its own per-launch bearer. It starts workers with `swarm_start`,
  reads them and reports back. The assistant is that lead, with speech as a
  new way to type into its terminal.
- **Voice = text typed into the lead's terminal.** The transcript goes through
  the same path as the optional task text (`sendWorkerInput`, paste then Return,
  serialized per run). No new channel to agents.
- **No new agent powers.** Everything the assistant can do is a `lazify-swarm`
  tool call, with the same validation (`swarm-plan.ts`) and approvals.

## Behaviour (proposed)

- A microphone control in the Agents page header, and a keyboard shortcut,
  hold to talk (push to talk). Pressing it starts recording, releasing stops.
- The transcript appears for review before it is sent. Send is explicit
  (Enter or button); Escape discards. An auto-send setting can come later.
- States shown: idle, recording (with elapsed time), transcribing, ready to
  send, sent, and each failure below. A control that cannot work is disabled
  with a reason, never silent.
- The default assistant (Claude or Codex) is a setting. Starting assistance
  mode launches a fresh lead of that kind, or reuses the live one. A stopped or
  replaced lead is never resumed or replayed (same rule as leader swarms).
- The assistant's panel is first in the selected workspace, as leaders already
  are. Spoken text and agent replies stay visible in that terminal.

## Capabilities used

Only `@chain/sdk`, through a new file in `src/platform/`.

| Need | Chain capability | Notes (from `agent-docs/capabilities/*/CONTRACT.md`) |
|---|---|---|
| Capture audio | `microphone`: `getUserMedia` plus `MediaRecorder` in the webview | Needs `chain.permissions.microphone` in `package.json`. macOS records `audio/mp4` AAC; store `recorder.mimeType`. Dev builds get their own permission row. |
| Store the recording | `desktop.files` / app `temp` folder | Recording is saved, then referenced. Delete it after transcription. |
| Speech to text | `desktop.speech.transcribe` | On-device only, no cloud fallback. One transcription at a time (`UNAVAILABLE` otherwise). macOS 26 needs no prompt; earlier macOS needs `speechRecognition` permission. First use of a locale may download a model (network once). Windows/Linux have no OS engine and need an installed model through `desktop.models`. |

**No new Chain request is needed for the first version.** Speech is
file-based, not live: "No live microphone transcription" is a stated non-goal.
Push to talk fits that. Live captions while speaking would need a streaming
speech request in `docs/chain-sdk-requests/`, described as what the app needs,
not how Chain builds it. Do not write it until a real requirement exists.

## Source locations (planned)

- `src/platform/speech.ts` — record, store, transcribe, clean up.
- `src/features/agents/hooks/use-voice-input.ts` — state machine and errors.
- `src/features/agents/components/assistant/` — control, transcript review.
- Reuse: `lib/swarm/swarm-leaders.ts`, `swarm-input.ts`, `use-monitor-panels.ts`.
- `package.json` `chain.permissions.microphone` (and `speechRecognition` if
  pre-macOS-26 is supported).

## States and failures to design before building

- Microphone refused (`NotAllowedError`): say how to allow it in System
  Settings. Do not retry in a loop.
- No speech heard (`text: ""`): say so, send nothing.
- Transcription busy (`UNAVAILABLE`): disable talk while one runs.
- Unsupported locale or platform (`UNSUPPORTED`): disabled with the reason.
- `PERMISSION_DENIED` before macOS 26: name the setting.
- Recording longer than a limit: stop and keep what was captured.
- Leader missing, exited or replaced between recording and send: fail closed.
  Do not retarget another panel.
- Double press and release races: one recording at a time.
- Misheard text is the main risk. It is why the transcript is reviewed first and
  why `swarm_start` approval stays on.

## Acceptance criteria

1. Hold, speak, release: a transcript appears within a few seconds for a short
   utterance (to be measured, not assumed).
2. Nothing reaches an agent until the user confirms.
3. The assistant starts a swarm only through `swarm_start` and its approval
   dialog; declining starts nothing.
4. The temp recording is deleted on success, failure and cancel.
5. Permission refusal, empty speech, busy engine and missing leader each show a
   specific message and leave the app usable.
6. No audio or transcript leaves the machine except the text the user
   confirms, typed into their own agent terminal.
7. Synthetic tests with a fake recorder, fake `speech` and fake terminal bridge
   cover the states above, including races.

## Shared interface (fixed before work is split)

Workers build against this and do not change it. If it is wrong, the leader
changes it here first. Only `src/platform/speech.ts` may import `@chain/sdk`.

```ts
// src/platform/speech.ts
export type VoiceFailure =
  | { kind: "microphone-refused" }
  | { kind: "speech-refused"; setting: "speech-recognition" | "dictation" }
  | { kind: "locale-unsupported"; locale: string }
  | { kind: "model-download" }
  | { kind: "busy" }
  | { kind: "no-input-device" }
  | { kind: "failed" };

export class VoiceError extends Error {
  constructor(readonly failure: VoiceFailure) { super(failure.kind); }
}

export type VoiceTranscript = { text: string; heardSpeech: boolean; locale: string };

export interface VoiceRecorder {
  start(): Promise<void>;            // resolves once the microphone is open
  stop(): Promise<VoiceTranscript>;  // never rejects for "nothing heard"
  cancel(): Promise<void>;           // discards, deletes any temp file, idempotent
}

export function createVoiceRecorder(options?: { locale?: string; maxMs?: number }): VoiceRecorder;
```

```ts
// src/features/agents/hooks/use-voice-input.ts
export type VoiceState =
  | { phase: "idle" }
  | { phase: "recording"; elapsedMs: number }
  | { phase: "transcribing" }
  | { phase: "review"; text: string }
  | { phase: "sent" }
  | { phase: "failed"; failure: VoiceFailure | { kind: "nothing-heard" } | { kind: "assistant-missing" } };

export function useVoiceInput(deps: {
  recorder: () => VoiceRecorder;                 // injected so tests use a fake
  send: (text: string) => Promise<"sent" | "assistant-missing">;
}): { state: VoiceState; press(): void; release(): void; confirm(text?: string): void; discard(): void };
```

Rules every worker follows:

- One recording at a time. `press` while not idle does nothing.
- `release` ends recording. `discard` and Escape call `cancel`. Unmount calls `cancel`.
- `confirm` is the only path to `send`. Text may be edited first.
- `send` targets the assistant's exact run and fails closed with
  `assistant-missing`. It never retargets another panel.
- Version 1 records with `MediaRecorder`, stores the file in the app `temp`
  folder, and calls `desktop.speech.transcribe`. When Chain ships
  `desktop.speech.listen` (request 32, accepted, contract draft), only
  `createVoiceRecorder` changes. The hook and UI do not.
- Chain's `listen` errors carry a stable `reason`. Version 1's `transcribe`
  errors name the setting only in the message, so unmapped ones become
  `failed`.
- Strings go through `translation.ts` in en, cn and kh, and are written by
  the UI worker only. Names stay one vocabulary: "Record", "Recording",
  "Send to assistant", "Discard".

## Not verified yet

Real microphone, OS permission prompts, real transcription quality and timing,
and a real Claude or Codex lead acting on spoken tasks. These need the user's
authorization and a disposable project.

## Open decisions

1. **Which agents can be the assistant.** Decided: the user chooses, from the
   agents that have a lead wiring (Codex and Claude today). See
   `swarm-agent-access.md`, "Opt-in lead". Not yet checked in a live session.
2. **Review before send, or auto-send.** Proposed: review first.
3. **Platforms.** Proposed: macOS first. Windows and Linux need an installed
   speech model and a model-management step.
4. **Persistent access.** The proposal adds none: the lead's access stays
   per-launch and in memory. Anything persistent needs your explicit approval.

## Hidden assistant, auto-approval and safety limits

Status: built, typechecked and unit-tested; not tried in a live session.

- **Hidden.** The assistant's panel is filtered out of Live Monitor while its
  session runs (`isHiddenAssistant` in `swarm-leaders.ts`, used by `use-monitor-panels.ts` and the grid). When
  the session exits, the panel reappears, so a failed start such as Claude's
  folder-trust prompt stays visible instead of failing silently.
- **One at a time, never restored.** The assistant's terminal is tagged
  `assistant: "true"`. Its access lives in the page that started it, so after a
  reload or restart `watchAgents` in `src/platform/agents.ts` closes any tagged
  session it finds and keeps it out of `listSessions`. Hiding the bar closes the
  running assistant. Unit-tested; not tried in a live session.
- **Auto-approved.** For a leader started as the assistant (`leadLaunch(agentId, true)`),
  `agent_start`, `agent_send` and `task_send` skip Lazify's approval popup
  (`requestAssistantApproval`), and Claude is launched with
  `--allowedTools mcp__lazify-swarm` so it does not stop to ask before using the
  Lazify tools. `swarm_*` and `app_*` still ask the user. Codex has no
  equivalent flag wired and is unverified.
- **Safety limits.** `assistant-brief.ts` tells the assistant never to delete,
  overwrite, move or reset app data or data on the computer, never to run or
  request destructive commands, and to stop and ask before anything important or
  irreversible. This is a prompt rule, not a code-level block.
- **Known gap.** The hidden assistant has no on-screen reply surface yet. Its
  answers stay in its terminal, which the user cannot see.

