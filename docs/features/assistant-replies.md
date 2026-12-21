# Assistant replies (captions)

Status: built and unit-tested, not tried live.
Extends `ai-assistance-mode.md` (pill, hidden assistant) and
`assistant-orchestrator.md` (tools).

## Why

The assistant runs hidden (its panel is not in Live Monitor), like Siri: the
user talks, work happens out of sight. But its answers and questions only ever
reached its own terminal, which the user cannot see. The assistant needs a
voice back: a short line on screen, and a system notification when the user is
looking at something else.

## Behaviour

- A new MCP tool for the assistant lead only: `assistant_say { text, kind? }`.
  `kind` is `"info"` (default: a result or status) or `"question"` (needs the
  user's answer before it goes on).
- The pill shows the line as a **caption** above the bar, in place of the error
  notice slot. It stays until dismissed or replaced; a newer line replaces the
  older one. An `info` caption fades out after a while; a `question` stays.
- A `question` also focuses the pill's text field, so the user can answer by
  typing or by voice. The answer goes to the assistant as it does today.
- When Lazify is not the focused window, the line is also sent as a system
  notification (title "Assistant", body the line), as the agent-done alerts are.
- The text is plain, capped at 280 characters, one paragraph. Longer text is
  refused with what to do ("Shorten to one or two sentences").
- Only a verified live assistant lead may call it. A swarm lead or any other
  caller is refused.
- The assistant brief tells it to put every result and every question through
  `assistant_say`, never rely on its terminal, and to keep to one or two
  sentences.
- Tone (2026-12-20): the brief also tells it to talk like a person (contractions,
  short sentences, commas and dashes where it would pause, a little warmth), because a
  flat report read aloud sounds monotone. A trained voice's variation (Piper
  `noise_scale` and `noise_w`) can't be set from the app yet: Chain request 42.
  Rendered samples of `ultron-ep60` at 0.667/0.8, 0.8/1.0 and 0.9/1.1 are the evidence;
  the owner hasn't picked one. Not listened to in the running app.
- Personality (2026-12-20): Settings > AI assistant > Personality has two text boxes,
  "What it calls you" (a name or nickname, 40 characters) and "How it talks" (the
  style in the user's own words, 300 characters), saved with the other assistant
  settings (`personality`, `callMe`). `assistantBrief(settings)` in
  `assistant-brief.ts` appends them to the brief after the rules, saying they change
  tone and wording only; empty settings give the plain brief. Used by the three places
  that pass the brief (start, promote, and Claude's `--append-system-prompt` in
  `swarm-server.ts`). It applies the next time the assistant starts, not to a running
  session. No character is built in: an Ultron-style or casual style is just text the
  user types. 27 tests pass; the text boxes were not looked at in the running app and
  the Khmer strings need review.

## Design

- `src/features/agents/lib/assistant/say/assistant-say.ts`: an external store
  (`subscribeSay`, `currentSay`, `say`, `dismissSay`) like `swarm-leaders.ts`,
  plus the `assistant_say` tool.
- The tool is added to `assistantTools` in `swarm-mcp.ts`.
- The notification uses `desktop.attention` through a new
  `src/platform/assistant-notify.ts` (the only place that calls `@chain/sdk`).
- `AssistantPill` reads the store with `useSyncExternalStore`, renders the
  caption (`AssistantCaption`), and focuses the input on a question.
- Strings: `agents.assistant_caption_dismiss` (en, cn, kh).

## Chain SDK

No request needed. `desktop.attention.isFocused()` and `notify()` already exist
and are in use by `src/platform/agents.ts` (see
`docs/chain-sdk-requests/07-attention-alerts.md`).

## Acceptance criteria

1. `assistant_say` from the assistant lead puts a caption above the pill.
2. A second call replaces the first; dismiss clears it.
3. `kind: "question"` keeps the caption and focuses the input.
4. With Lazify unfocused, a notification is requested; with it focused, none.
5. A non-assistant caller, a missing leader, empty text or text over 280
   characters is refused with a message that says what to do.
6. The brief names the tool.
7. Typecheck and the covering tests pass.

## Not in scope

Showing a history of replies.

## Spoken replies

Status: built and unit-tested, not tried live.

- Every accepted `assistant_say` line (info and question) is also read aloud
  when spoken replies are on. Off by default; the choice is kept in
  `localStorage` (`lazify.assistant-spoken-replies`).
- The voice is Chain's `desktop.tts` (on-device sherpa-onnx), the capability
  Mneme's read-aloud uses, with a Piper voice pack from sherpa-onnx's
  `tts-models` release (`en_US-lessac-medium` by default; `src/platform/tts.ts`
  pins five by size and SHA-256), installed through `desktop.models`. No new
  provider, key or dependency.
- `desktop.tts` only exists in a build with `"chain": { "gpl": true }` in
  `package.json`, because it links espeak-ng (GPL-3.0). That flag is now set:
  a release built with it must be offered under GPL-3.0 terms. See
  `chain-sdk/agent-docs/capabilities/models/research/LICENSING.md`. Remove the
  flag and turning spoken replies on reports that the voice couldn't load.
- The pill's "More options" menu has "Turn spoken replies on/off". Turning it
  on without the voice installed asks before the 67 MB download, shows the
  percentage, then loads the voice. A failed download or load says which, and
  the setting stays off.
- Settings has an **AI assistant** section
  (`features/settings/components/AssistantSection.tsx`): the spoken replies
  switch and the five voices, each with its own Download, Cancel with
  percentage, Use this voice and Remove. The switch is disabled, with the
  reason, until the voice in use is downloaded. The first voice downloaded
  becomes the one in use; removing the one in use turns spoken replies off.
  The choice is kept in `localStorage` (`lazify.assistant-voice`). The
  assistant can open the section with `app_open_settings` tab `assistant`.
- A download that fails says why on that voice's row and in the pill: a
  network failure, or a file that no longer matches its pinned hash
  (`INTEGRITY_FAILED`), which needs a Lazify update or another voice. A
  cancelled download says nothing.
- A newer line, sending a message, toggling the microphone, dismissing the
  caption or turning the setting off stops the speech.
- While a line is being prepared or played the hands-free recorder is not
  running, and a recording open at that moment is dropped, so the reply never
  reaches the speech recognizer. Listening resumes when the audio ends. The
  cost: talking over a reply does not interrupt it; the user toggles the
  microphone (button or shortcut) or types.
- Code: `src/platform/tts.ts` (the only `@chain/sdk` calls),
  `lib/assistant/say/spoken-replies.ts` (store, `speak`, `stopSpeaking`),
  `components/assistant/use-spoken-replies.tsx` (menu item, download prompt,
  failure text). Tests: `spoken-replies.test.ts`,
  `assistant-pill-speech.test.tsx`, `assistant-say.test.ts`,
  `tests/features/settings/assistant-section.test.tsx`,
  `tests/platform/tts.test.ts`.
- Unverified: a real `chain dev` build with the flag, the download, audio
  playing in the window without a click, and how it sounds. The Chinese and
  Khmer strings need review. The loaded voice is freed after 60 seconds idle.
- Playback (2026-12-18): Jarvis and Ultron are speakers 9 (`bm_george`) and
  10 (`bm_lewis`) of the Kokoro pack `kokoro-int8-en-v0_19`, streamed one
  sentence per chunk. Measured on an M3 Pro with the app's own engine build,
  that pack makes audio about 1.6 times faster than it plays, so a short
  first sentence ended up to 1.5 seconds before the next one existed.
  `startDelay` in `voice-output.ts` now holds the first sentence back by the
  estimated shortfall. Ultron's effect chain (`metallicChain`: 55 Hz ring
  modulation, 14 ms feedback echo, playback at 0.92) is bypassed by giving
  Ultron the `clean` style in `src/platform/tts.ts`; the chain is still in
  the file. Not listened to in the running app.
- Voice character (2026-12-19): that bypass left both voices as plain Kokoro
  speakers, so neither sounded like its character. `VOICE_CHARACTERS` in
  `voice-output.ts` is now the one table to tune: Jarvis is `polished`
  (presence and air lift, a faint drifting double, a short room), Ultron is
  `metallic` (played at 0.9 so it is slower and deeper, more body, soft
  saturation, a stronger double, a quiet 9 ms resonance, a longer dark room).
  The old chain it replaces was 55 Hz ring modulation at 0.45 mix, a 14 ms
  echo at full level with 0.38 feedback, and playback at 0.92; the ring
  modulation and the full-level echo were the "cheap filter" sound and are
  gone. Each voice has an output level so it is as loud as the untreated
  voice. Rendered offline in Chrome through the same chain with a macOS
  British voice as input: no clipped samples, loudness within 1.5 dB of
  untreated. Not listened to by a person and not tried with Kokoro in the
  running app. The whole-recording fallback (used only when streaming cannot
  start) still plays untreated.
- Real Jarvis voice (2026-12-19, request 37): Jarvis is now a community
  Piper voice (`jgkawell/jarvis`, medium, 22.05 kHz) with no effects, a
  download the user starts in Settings like the Kokoro pack. It installs as
  model `jarvis-piper` from three pinned parts: the author's `.onnx` and
  `.onnx.json` at one commit, and sherpa-onnx's `espeak-ng-data.zip` for
  pronunciation, so it does not depend on the Kokoro pack (about 72.6 MB in
  all). Ultron stays Kokoro speaker 10 with the `metallic` chain: no Ultron
  speech model exists. Hashes came from Hugging Face's and GitHub's own
  listings and the 7 kB config; the voice itself was never downloaded here,
  so installing and speaking with it is untried. The voice imitates a film
  character and its training audio came from a game; whether to ship it to
  other users is the owner's open decision.
- Voices cleared (2026-12-19): the owner listened and rejected both. The
  community Jarvis voice is distorted, in the app and in its author's own
  samples, and Ultron was only a stock voice with effects. Jarvis, Ultron,
  the Piper voice and the whole effect chain (`VOICE_CHARACTERS`,
  `characterChain`, voice styles) are removed. Until request 38 ships (a
  voice taken from a short reference recording), the list holds one plain
  voice: George, Kokoro speaker 9 (`bm_george`), played untreated. A saved
  choice of `jarvis` or `ultron` falls back to it. The playback and
  first-sentence hold (`startDelay`) are unchanged. The bullets above from
  2026-12-18 and 2026-12-19 describe code that no longer exists.
- Imported voices (2026-12-19): Settings can import a cloned voice from a
  `voice.json` plus a recording; it speaks through Pocket TTS with the pack's
  seed. See `voice-import.md`.

## What shipped

- `src/features/agents/lib/swarm/swarm-mcp.ts` registers `assistantSayTool`
  in `assistantTools`. Only a current assistant lead can call
  `assistant_say({ text, kind? })`. The tool refuses missing or stale leads,
  other callers, non-string or blank text, and kinds other than `info`
  (default) or `question`. It checks the 280-character limit on trimmed text
  before collapsing whitespace and line breaks to single spaces.
- `src/features/agents/lib/assistant/say/assistant-say.ts` holds the tool
  and one in-memory caption. `currentSay()` returns `{ id, text, kind }` or
  `null`. `subscribeSay(listener)` returns an unsubscribe function.
  `dismissSay()` clears the caption. The planned public `say()` became a
  private `publish()`. Each accepted call replaces the caption with a new
  ID and returns `{ result: { shown: true } }` without waiting for notification
  delivery.
- In `src/features/agents/components/assistant/AssistantPill.tsx`, `LivePill`
  subscribes with `useSyncExternalStore`. `PillFrame` renders the caption
  inline above the smaller pill, so an error can appear alongside it.
  There is no separate `AssistantCaption` component. Info captions clear
  after 12 seconds with no fade animation. Questions focus the input and
  stay until dismissed or replaced. The settings icon opens the agent picker.
- `src/platform/assistant-notify.ts` uses Chain's existing `desktop.attention`
  capability. When `isFocused()` returns false, `notifyWhenAway` calls
  `notify()` with ID `assistant-say`, title “Assistant” and the normalized
  line as the body, then calls `requestAttention()`. The tool ignores
  notification errors. No new SDK request was needed.
- `src/i18n/translation.ts` maps `Agents.AssistantCaptionDismiss` to
  `agents.assistant_caption_dismiss`. The dismiss button's accessible label
  in `src/i18n/lang/` is “Dismiss message” in `en.json`, “关闭消息” in
  `cn.json` and “បិទសារ” in `kh.json`.

Typecheck and unit tests passed. Under `tests/features/agents/`,
`assistant-say.test.ts` covers normalization, default kind, replacement,
dismissal, caller and input refusals, and the call to a mocked notification
helper. `assistant-approval.test.ts` checks that the assistant gets automatic
approval through `requestAssistantApproval` while other leads still prompt.

**Still unverified** — No live session has exercised the caption, timer,
input focus or reply flow. The focus check and real desktop notification
still need testing. The Chinese and Khmer wording still needs review.

## Assistant settings

Settings > AI assistant has two more blocks, saved together under
`lazify.assistant-settings` by `lib/assistant/assistant-settings.ts`:

- **Replies**: speech speed (0.5 to 2, passed to Chain `desktop.tts` as `speed`
  and left out at 1), volume (0 to 100%, a master gain in `createVoiceOutput`
  and `audio.volume` on the fallback player) and text replies. Speed and volume
  apply from the next reply. With text replies off the info caption is hidden
  only while spoken replies are on; questions always show.
- **Assistant agent**: agent (Claude or Codex, which the assistant starts
  with), model, and account. The model list follows the agent: Claude takes
  Opus, Sonnet or Haiku as `--model`; Codex takes `gpt-6.3-astra`,
  `gpt-6.2-sol` or `gpt-6-luna` as `-c model="…"` (a fixed list in
  `assistant-settings.ts` taken from the local Codex model list, so it can go
  stale; Default leaves the choice to the agent). A model that belongs to the
  other agent is ignored. Accounts are those signed in to the chosen agent
  (`listAccountDetails`), so an account with only Codex isn't offered for
  Claude. Active account means whatever is chosen when the assistant starts, and
  a removed account falls back to it. All three apply the next time the
  assistant starts.

Unit tests cover the store, the speed and volume reaching the engine and the
output, the `--model` and Codex `model` arguments, the agent and account reaching `start`, the caption rule
and the settings controls. Not tried in the running app: whether Pocket (the
imported voices) honours `speed`, how the volume sounds, and starting the
assistant under an account that has no login for the chosen agent (it shows
that agent's login screen).

## How to change it

- Adjust `INFO_CAPTION_MS` in `AssistantPill.tsx` for the info timeout.
- Adjust `MAX_CHARACTERS` in `assistant-say.ts` and update the length test.
- Edit the `title` passed to `notify()` in `src/platform/assistant-notify.ts`.
- In `src/features/agents/lib/assistant/assistant-brief.ts`, edit the
  “Your terminal is hidden” instruction in `ASSISTANT_BRIEF` and keep
  item 16 of `ASSISTANT_GUIDE` in sync.
