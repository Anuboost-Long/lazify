# Assistant speed and presence

Status: planned; being built in one session (see "What shipped" at the end).
Extends `ai-assistance-mode.md`, `assistant-orchestrator.md`,
`assistant-app-control.md`, `assistant-replies.md`.

## Source

Feedback from the assistant itself during a live voice session on 2026-12-18.
Nothing has been measured yet. The diagnosis: most of the wait is the
assistant's reply path (extra round-trips, large context, a double reply), not
transcription; transcription's problem is accuracy and cutting sentences early.

## Steps and owners

| Step | What | Where |
|---|---|---|
| 1, 15 | Per-stage timing log, measured before and after | `src/shared/lib/agents/assistant-timing.ts` (`markStage`, `timingLog`); marks added by each owner |
| 2, 3, 4, 5, 7 | Reply path: preload tools, lean context, one reply not two, faster model or low effort for simple commands, fewer wasted turns | `src/features/agents/lib/assistant/**`, assistant launch args in `lib/swarm/swarm-server.ts` |
| 6 | One-call app actions | `src/features/agents/lib/app-control/**`, `lib/swarm/app-tools.ts` |
| 8, 9 | Transcription: wait for an end-of-speech pause; vocabulary | `src/platform/speech.ts`, `speech-gate.ts`, `use-voice-input.ts` |
| 10-14 | Pill: working state, logo-only pill with hover controls, real mic icon, always above modals | `src/features/agents/components/assistant/**` |

Timing stages: `speech-end` → `transcript-ready` → `first-token` → each
`tool-call` → `reply-shown`.

## Chain SDK

Step 9 needs a way to give the recognizer vocabulary. The speech contract takes
only `locale`. Request: `docs/chain-sdk-requests/35-speech-vocabulary-hints.md`.
Until Chain provides it, the app corrects known mistakes in the transcript
(cloud/code/lazy by chain) itself; that is a stopgap, not the fix.

## Constraints

Steps 11 and 12 replace the bar this session just shrank; the caption and trust
prompt (`assistant-replies.md`, `assistant-folder-trust.md`) must keep working
with the logo pill.

## Acceptance

Each step's own requirement from the task, plus: typecheck and the covering
tests pass; nothing is claimed as measured or working live unless it was.
Step 15 cannot be done without a live voice session: it is recorded as
unmeasured if none ran.

## Original requirements (verbatim from the task)

- Step 1 - Measure. Log time per stage for each voice request: speech end -> transcript ready -> model first token -> each tool call -> reply shown.
- Step 2 - Preload the assistant's tools. The lazify-swarm tools arrive deferred, so the first use of each cost an extra lookup round-trip (7 lookups in one short session).
- Step 3 - Give the assistant a lean context. It loads the full coding rules, about 200 skill descriptions and browser instructions it never uses for voice commands.
- Step 4 - Remove the double reply. Every answer is one assistant_say call plus a final terminal message nobody sees. Show the final message directly, or let assistant_say end the turn.
- Step 5 - Use a faster model or low effort for simple commands (navigate, open, click); keep the larger model for task planning.
- Step 6 - Add one-call actions for common requests instead of snapshot + click: open a settings tab, open a project's Tasks, close a panel by session id, toggle full screen (no control exists today).
- Step 7 - Remove wasted turns: state the 280-character limit in assistant_say's description (one reply was rejected and resent), and skip the '[Lazify] agent finished' line when that output was already read.
- Step 8 - Transcription, sentence ends: wait for an end-of-speech pause before sending. Fragments arrived mid-sentence ('Between?', a sentence ending in 'and.').
- Step 9 - Transcription, names: give the recognizer the app's vocabulary. It heard 'cloud' for Claude, 'code' for Codex and 'lazy by chain' for lazify-chain.
- Step 10 - Show a working state in the pill. Today it says 'Listening' even while the assistant acts on an instruction. From instruction received until reply shown, show 'Working' plus the current action ('Opening Settings'). Show 'Listening' only while waiting for speech.
- Step 11 - Redesign the pill as a small logo. Replace the bar with the animated border by the Lazify logo alone, taking very little space; the logo pulses to show state (listening, working, speaking).
- Step 12 - Controls on hover only. Hovering the logo reveals: settings, stop recording, mute microphone, close the assistant. They hide again when the pointer leaves. Keep them reachable by keyboard focus too.
- Step 13 - Use a real microphone icon for the mic control instead of the small dot shown today, with a crossed-out microphone when muted.
- Step 14 - Keep the assistant above everything. Today an open modal covers and blurs it. The assistant and its replies must sit above every modal and backdrop, never blurred, and stay clickable while a modal is open.
- Step 15 - Measure again with Step 1's log and compare before and after; record the numbers in the feature doc.

## Notes for the workers

- Reply path: no `--bare` (it disables OAuth login). Verify each Claude flag in `claude --help` before using it; report any you cannot confirm. Candidates: `--disable-slash-commands`, `--effort low`, `--tools`, env `ENABLE_TOOL_SEARCH`, env `CLAUDE_CODE_DISABLE_CLAUDE_MDS`. Keep `--allowedTools mcp__lazify-swarm` and `--strict-mcp-config`.
- App actions: closing a panel or anything that discards data goes through the approval gate; the assistant's auto-approval does not cover `app_*`.
- Voice: the vocabulary request to Chain is `docs/chain-sdk-requests/35-speech-vocabulary-hints.md`; the transcript correction here is a stopgap.
- Pill: the reply caption and the folder-trust prompt must keep working with the logo; typing must stay reachable; honour prefers-reduced-motion.

## Decision: no forced low effort (Step 5)

The assistant keeps its default model and effort. One session cannot change
effort per request, and a fixed low effort would also shallow-think task
planning. Instead of trading answer quality for speed, the pill shows when the
assistant is working (Step 10), so a slow answer reads as thinking, not as stuck.
Revisit only if measured delay is still the problem (Step 15).


## Design reference: the pill

Matches the demo recording the user shared (a floating "Talk or type" pill):

- The Lazify logo is a round orb and the drag handle. It pulses for working and
  speaking. While the microphone is recording, the logo gives way to five bars
  (`MicLevel.tsx`) whose height follows the live level of the stream being
  recorded: `createVoiceRecorder`'s `onLevel` reports it every 100 ms and the
  bars are written straight to the DOM, with no React render. Under
  `prefers-reduced-motion` the bars keep their height and fade with the level.
  When no sound arrives (track muted, audio engine not running, a second of
  exact silence, or no `AudioContext`) a crossed-out microphone and a line
  saying so replace the bars. Muted, the logo carries a small crossed-out
  microphone.
- Hover or keyboard focus opens one slim rounded bar: a borderless text field
  ("Ask the assistant"), a **more** button, and one round action button
  (mute or unmute the microphone, send when there is text, play before the
  assistant has started). Muting drops the phrase in progress and leaves the
  assistant's work and replies alone.
- The more menu (shared `ContextMenu`, mounted inside the top-layer pill via its
  `container` prop) holds: mute or unmute microphone, spoken replies, **Stop
  current work** while the assistant is working (sends Escape to its terminal),
  the agent choices before start, and Hide assistant. Nothing else is a
  separate button.
- Status and replies sit under (or over) the bar. "Working" is a small
  fully-rounded chip. The reply caption, prompts and errors can wrap, so they
  are left-aligned blocks with a `rounded-2xl` corner (`BUBBLE` in
  `AssistantPill.tsx`); they must not also carry `rounded-full`, which wins
  over any other radius class in the built stylesheet.
- `FormInput` gained a `bare` variant for the borderless field.

## Decision: the brief is a system prompt, not a typed message

Claude cannot be trained from here, but the brief does not need to be typed
into it. For a Claude assistant started by Lazify, `ASSISTANT_BRIEF` is passed
as `--append-system-prompt`, so it is part of the session from the first
moment, costs no turn, and is cached. A Codex assistant, and an open session
promoted to assistant, cannot take a system prompt that way and still get the
brief typed once at start (never per message). To change the assistant's
behaviour, edit `assistant-brief.ts`.

## The bar opens vertically

The bar no longer opens to the right or left of the orb. It opens above the
orb when the orb is in the lower half of the window and below it otherwise,
centred on the orb and clamped to the window, with the status and reply chips
beyond it.

## What shipped

| Step | Status | Where |
| --- | --- | --- |
| 1 Timing log | Done | `shared/lib/agents/assistant-timing.ts`; one `[assistant-timing]` line per request. "First token" is approximated by the first tool call. |
| 2 Preload tools | Done | Claude: `ENABLE_TOOL_SEARCH=false`. Codex: `direct_only_tool_namespaces` for `mcp__lazify-swarm`. |
| 3 Lean context | Done | No CLAUDE.md, slash commands, built-in tools or skills for the assistant (`swarm-server.ts`). |
| 4 One reply | Done | Replies go through `assistant_say` and the turn ends after it. |
| 5 Faster model, low effort | Not done on purpose | See "Decision: no forced low effort". A working indicator shows instead. |
| 6 One-call app actions | Done | `app_open_settings`, `app_open_tasks`, `app_close_panel`, `app_toggle_fullscreen`. |
| 7 280 characters, skip redundant notices | Done | `assistant-say.ts`; `agent-notices.ts` skips "finished" when nothing new was read. |
| 8 End-of-speech pause | Done | `speech-gate.ts`: 1600 ms, dangling-word fragments held. A held fragment waits until more speech or a discard. |
| 9 Vocabulary | Done | `ASSISTANT_VOCABULARY` goes to `desktop.speech.transcribe` (Chain request 35, delivered). The name corrections in `speech-gate.ts` stay for engines that report `vocabularyApplied: false`. Project names are not in the list yet. |
| 10 Working state | Done | Orb pulse and a "Working" chip. |
| 11 to 13 Pill, hover controls, mic icon | Done | `AssistantPill.tsx`. |
| 14 Above modals | Done | Top-layer popover; `ContextMenu` `container` prop, `Tooltip` mounts inside it. |
| 15 Re-measure | Not done | Needs a live voice session. No before or after numbers exist. |

Also shipped: the assistant's actions ask first when their text looks destructive
(`assistant/safety/dangerous-text.ts`, a pattern list only), agent panels show
Working or Standing by, and a swarm lead is told when a worker goes quiet for
60 s without reporting.

Not verified live: the pill on screen, hover placement, captions, notifications,
the trust prompt, any voice behaviour, and the Codex launch flags.
