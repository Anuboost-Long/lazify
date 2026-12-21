# 42 — Let the app tune how varied a trained voice sounds

## What the app needs

A trained `vits` (Piper) voice reads flat. The app needs to choose how much the
pitch and timing vary from word to word, as Piper's own settings allow, so a reply
can sound lively instead of monotone.

## Why it is needed

2026-12-20, `ultron-ep60` rendered with the same seed and three settings of
Piper's variation values. Defaults are `noise_scale` 0.667 and `noise_w` 0.8; the
samples used 0.8 / 1.0 and 0.9 / 1.1. The owner wants the assistant to feel human
and not monotone, and the only lever left once the wording is fixed is these two
values.

## Why existing capabilities do not cover it

`desktop.tts` (`agent-docs/capabilities/tts/CONTRACT.md`) takes `speed` for `vits`
models. `seed` and `temperature` apply only to `pocket`. The app cannot reach the
two variation values of a `vits` model.

## What the app asks for

Needs, not a design: for a `vits` model, a way to pass the variation of pitch and
the variation of timing for a call (or once in the model's config), with the
model's own defaults when omitted.

## What is not part of this request

- Emotion, laughs or other non-speech sounds. A `vits` voice cannot produce them.
- Training or exporting voices (voice-chameleon).

## Platforms

Not platform-specific.
