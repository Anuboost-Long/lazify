# 37 — Speak with community character voice models

## What the app needs

Lazify's assistant has two voices, Jarvis and Ultron. Today both are stock
British speakers of the Kokoro pack, and the character was added with audio
effects in the window. The owner does not want effects: each voice should come
from a model that already sounds like the character.

Two things are needed, because the two voices exist in different forms.

1. **Speak with a Piper voice as its author published it.** A Jarvis voice
   exists as a plain Piper voice: one `.onnx` and one `.onnx.json`
   (`huggingface.co/jgkawell/jarvis`, `en/en_GB/jarvis/medium`, 63.5 MB, and
   `high`, 114 MB). The app needs to install those two files and synthesize
   and stream with them like any other voice.
2. **Give synthesized speech the voice of a voice-conversion model.** No
   text-to-speech model of Ultron was found. What exists is a voice-conversion
   (RVC) model (`huggingface.co/binant/ultron_marvel`: `model.pth` 56.3 MB,
   `model.index` 199 MB). The app needs speech it synthesizes to come out in
   that model's voice, in the same streamed chunks `desktop.tts.stream` gives
   now, so replies still start before the whole text is spoken.

## Why it is needed

Effects change tone, depth and room, not how someone speaks. The owner heard
the result as a filter on a generic voice (2026-12-18) and then as a plain
British voice once the filter was bypassed. Only a model trained on the
character's voice closes that gap.

## Why existing capabilities do not cover it

- `desktop.models.install` takes one `url` per id ("One folder per id",
  "Installing an id that's already installed replaces it"), so a voice made
  of two separately hosted files cannot be installed as one model.
- `desktop.tts`'s `vits` config needs `tokens` and, for Piper, `dataDir`
  (espeak-ng-data). A published Piper voice has neither: the token table is
  inside its `.onnx.json`. The packs Lazify used before were sherpa-onnx's
  repackaged ones, which also carry metadata inside the `.onnx` that the
  author's file does not have. Not verified: whether the engine loads the
  author's `.onnx` unchanged.
- Nothing in `desktop.tts`, `desktop.speech` or `desktop.models` changes the
  voice of existing audio.

## Open questions Chain should know about

- **Model format.** The Ultron model is a PyTorch `.pth`, which can carry
  code. `desktop.models` is for data-only packs ("nothing downloaded is ever
  run"). The app is not asking for that rule to bend; a data-only form of the
  model (for example ONNX) would be needed, and none was found published.
- **Provenance.** The Jarvis repo says MIT, but its author says the training
  audio was pulled from a mobile game. The Ultron repo has no license and is
  the Marvel Rivals game character, not the film. Both imitate real
  performers. Whether Lazify may ship these in its catalog is the owner's
  decision and is not settled; the capability is the same if the user
  supplies the files instead.
- **Speed.** Kokoro makes audio about 1.6 times faster than it plays on an
  M3 Pro with the app's build. Conversion on top must still keep ahead of
  playback or replies will gap.

## Not asked

- Which engine does the conversion, how a Piper voice is prepared for the
  engine, and the shape of both contracts are Chain's decisions.
- Training or cloning a voice from recordings.
- Any cloud service. Both must run on the device.
- Windows beyond what `desktop.tts` supports today; macOS first.
