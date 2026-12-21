# 36 — Speech that starts playing before the whole text is spoken

## What the app needs

Lazify reads the assistant's replies, and longer text, aloud with Kokoro.
`desktop.tts.synthesize()` resolves only when the whole WAV exists, so the
wait before the first word grows with the text, and the app has to split text
into sentences itself and chain separate calls. Those calls leave audible gaps
and a reset in intonation between sentences, which is part of why the reading
sounds stiff.

The app needs audio to be handed over in pieces as the engine produces them:
for one `text`, a sequence of audio chunks (16-bit mono PCM at the model's
sample rate, with that rate stated once), in order, ending when the text is
done, so the app can start playing the first chunk while later ones are still
being made.

## Why it is needed

- Time to first word: a reply of two sentences waits for both. Reading a
  paragraph waits for the whole paragraph.
- Natural flow: the engine sees the whole text, so sentence boundaries get
  its own pauses and intonation instead of the app's.

## Why existing capabilities do not cover it

`agent-docs/capabilities/tts/CONTRACT.md`: `synthesize` resolves one
`desktop.files` reference after the whole WAV exists ("No streaming: the whole
WAV exists when the promise resolves. Apps split long text into paragraphs
themselves."). `compile` makes one `.m4a` and is for offline listening, not
for starting to play early.

## Not asked

- How chunks are cut (per sentence, per token batch) and how they are
  delivered (events, async iterator, files) is Chain's decision.
- Cancelling: stopping a stream the user interrupted is wanted, in whatever
  shape fits `cancel()`.
- Any new engine, voice cloning or audio effects. Lazify already runs Kokoro
  through the existing capability and does effects on its own side.
- Windows beyond what the existing tts capability supports; macOS first.
