# 38 — Speak in the voice of a short reference recording

## What the app needs

Lazify's assistant should speak as a chosen character (Jarvis, Ultron, or any
voice the user picks). The app needs to hand Chain a short recording of a
voice, with the words spoken in it, and get text spoken in that voice:

- synthesize and stream text with a voice taken from a reference recording
  (a few seconds to about 30 seconds of one speaker), not from a speaker id;
- in the same streamed chunks `desktop.tts.stream` gives now, so a reply
  starts before the whole text is spoken;
- with the model weights installed through `desktop.models`, like every
  other voice, and the reference recording supplied by the app (a file the
  user chose, or one the app stored).

## Why it is needed

The owner listened to every other route on 2026-12-19 and rejected each:

- a stock Kokoro speaker with audio effects sounds like a filter on a generic
  voice;
- the one community voice model of Jarvis (request 37, part 1) is distorted,
  in the app and in its author's own samples;
- no speech model of Ultron exists, and the voice-conversion model that does
  is a PyTorch file Chain must not load (request 37, part 2, deferred).

Training a voice per character needs far more clean audio than exists for a
film character. A model that takes the voice from one short recording needs
none, and one capability then covers any voice.

## Why existing capabilities do not cover it

`agent-docs/capabilities/tts/CONTRACT.md` says so itself: "No voice cloning
(ZipVoice, Pocket)". Every config type (`kokoro`, `vits`, `piper`, `kitten`)
picks a voice by speaker id from the model; none takes reference audio.

## What the app does not know

- Which model family is good and fast enough. The request's bar: on an M3 Pro
  it must make audio faster than it plays, or replies will gap, and the owner
  judges likeness by ear. Please measure speed and say what was measured.
- How long a reference must be, what format it may be in, and whether the
  words spoken in it are required. The app can record, trim and store audio
  (`audio-recorder`, `desktop.files`) if Chain says what it needs.

## Not asked

- Which engine or model family, and the contract's shape, are Chain's
  decisions.
- Training, fine-tuning, or converting the voice of existing audio.
- Any cloud service; it must run on the device.
- Shipping any particular person's voice. The app supplies the reference;
  Chain ships none. Whose voice a user may imitate is the app owner's
  responsibility, not the capability's.
- Windows beyond what `desktop.tts` supports today; macOS first.
