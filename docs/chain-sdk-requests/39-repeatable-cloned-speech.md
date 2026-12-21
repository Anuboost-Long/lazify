# 39 — Make speech from a reference recording repeatable and tunable

## What the app needs

With a cloning voice (request 38, Pocket TTS), the same text spoken from the same
reference comes out differently on every call. The app needs control over that
variation:

- the same text, reference and settings giving the same audio, or, where the
  engine cannot promise that, a way to lower the variation;
- whichever generation settings the engine really offers for these models
  (randomness, seed, steps, speed), passed through by the app.

## Why it is needed

2026-12-19, Pocket int8 from one 21.8 s reference, line b (24 words), three runs:
7.60 s, 8.48 s and 8.00 s long, with 8.3%, 0% and 4.2% word error when transcribed
back. The owner rated the 0% run the best of every voice tried so far. A live
assistant cannot pick the best of several takes, so unless the good result can be
made the usual one, the voice is unreliable.

## Why existing capabilities do not cover it

`desktop.tts` (`agent-docs/capabilities/tts/CONTRACT.md`) takes `reference`,
`voice` (rejected together with `reference`) and `speed`. The engine's generation
config has an `extra` JSON field that Chain passes empty
(`research/VOICE_CLONING.md`: "`num_steps` and `extra` were never varied"). The app
cannot reach it.

## What the app does not know

- Whether Pocket's `extra` holds a seed or a temperature, and which of its
  settings change the clarity or the likeness. Please read what the pinned engine
  accepts and say what you found.

## Not asked

- The contract's shape and which settings to expose are Chain's decisions.
- ZipVoice, a new engine, or any audio effect.
