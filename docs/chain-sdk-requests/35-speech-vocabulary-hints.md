# 35 — Vocabulary hints for speech transcription

## What the app needs

Lazify's voice assistant hears product and tool names wrong: "cloud" for
Claude, "code" for Codex, "lazy by chain" for lazify-chain. The app needs to
hand the recognizer a short list of words and phrases it should expect, so
transcription favours them.

Concretely: an optional list of strings passed with a transcription request
(`desktop.speech.transcribe(source, { locale, vocabulary: ["Claude", "Codex",
"Lazify", "lazify-chain"] })`), applied by whichever engine runs, to the extent
that engine supports it.

## Why it is needed

Names the app cares about are not ordinary words, so a general model picks the
nearest common word. The app can patch a few known mistakes after the fact, but
that cannot recover a word the engine never considered, and it cannot cover
project names that differ per user.

## Why existing capabilities do not cover it

`desktop.speech.transcribe` takes only `locale` (and `engine`). There is no way
to bias recognition.

## Not asked

How each engine applies the list (custom language-model phrases, contextual
strings, hotwords) is Chain's choice. If an engine cannot bias, an ignored list
with a result field saying so is enough; the app keeps its own correction step.
