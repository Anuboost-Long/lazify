# 32 — Live speech transcription from the microphone

## What the app needs

AI assistance mode (`docs/features/ai-assistance-mode.md`) lets the user talk to
an assistant agent. The app needs text from the microphone while the user is
still speaking, so it can show words as they are recognized and send the final
text the moment the user stops.

Concretely:

- Start listening, and receive partial text that updates as the user speaks,
  then a final text for each finished phrase.
- Stop listening, and receive the last final text promptly.
- Cancel listening and discard everything.
- Know when no speech was heard, and when the microphone or recognition is
  refused or unavailable, with a reason the app can show.
- A locale choice, defaulting to the system locale, and a way to ask which
  locales work on this machine (as `desktop.speech.locales()` does).

## Why it is needed

`desktop.speech.transcribe` works on a stored file and its contract lists
"No live microphone transcription" as a non-goal. The workaround is
push-to-talk: record with `MediaRecorder`, save, transcribe after release. That
works, but nothing appears while speaking, the wait after release is
unmeasured, and a long utterance cannot be checked before it ends.

## Why existing capabilities do not cover it

- `microphone` gives the webview a stream, but no recognition.
- `speech.transcribe` needs a finished file and allows one transcription at a
  time, so chunking a live recording into it would be fragile and slow.

## Constraints from the app

- Audio must stay on the machine, as with `speech` today. No cloud recognition.
- The app declares its own permission text, as with `microphone`. A refusal
  should not leave the app in a state where it cannot try again.
- One listening session at a time is fine.

## Not part of this request

Speaker labels, translation, summarizing, wake words, and listening while the
app is closed or in the background. How the text becomes an agent task stays the
app's job.

## Platforms

macOS needed now. Windows and Linux: not verified, and the on-device model
route may be the only option there.

## Acceptance (from the app's side)

Partial text appears while speaking; a final text arrives within a stated
bound after the user stops; cancel leaves nothing running; every refusal and
unavailable case maps to a distinct, showable reason. The app's own tests
use a fake of the capability, so the real timing is the only item that needs a
real microphone.
