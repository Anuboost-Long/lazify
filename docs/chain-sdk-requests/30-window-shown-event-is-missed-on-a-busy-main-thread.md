# Capability Request 30 — `window-shown` is missed on a busy main thread

Source: Lazify's launch screen (`docs/features/launch-screen.md`), reported
as "the light expanding is not smooth at all" and "frame still slow when
load" against Mneme's launch screen feeling smooth by comparison,
2026-10-25.

**Not part of this request:** anything about the launch screen's own CSS or
timing. The intro never starts at all — this is upstream of it.

## What happens today

Reproduced against the real `tauri dev` window (not a browser tab — Chrome
doesn't run the Tauri bridge, so this doesn't reproduce there), screenshotted
over 8+ seconds and after explicitly activating the window: the launch
screen sits on its background grid forever. No icon, no glow, no wordmark —
the intro never plays, and the app never dismisses it.

The cause is a race between two independent async round trips that both
start from the same `@chain/sdk` import, with no ordering between them and
a one-shot event in the middle:

1. `packages/sdk/src/window.ts:232-234` — as soon as `@chain/sdk` is
   imported, two `requestAnimationFrame`s later it calls
   `invoke('window_page_painted')`.
2. `.chain/native/src/window.rs:308-314` (`window_page_painted`) — on
   receiving that, if the window is still `awaiting: Some(FirstPaint)`, it
   calls `show()`.
3. `show()` (`window.rs:126-137`) runs via `on_main(window, ...)` — queued
   onto the AppKit main thread — and only once it actually runs does it
   clear `awaiting` and `emit_to(..., "chain://window-shown", ())`. The
   emit happens exactly once; Tauri does not replay it to a listener that
   subscribes afterward.
4. Meanwhile, the app's own `whenWindowShown()`
   (`src/platform/app-window.ts`) calls `desktop.window.isShown()` — a
   plain `#[tauri::command]` (`window_is_shown`, `window.rs:300-304`) that
   does **not** go through `on_main` and answers immediately from whatever
   `awaiting` currently holds.

If the main thread is busy — e.g. mounting a React tree heavier than
Mneme's — `show()`'s `on_main` closure can still be queued, not yet run,
when `window_is_shown` is evaluated. `isShown()` then correctly answers
`false`, so the app falls through to `desktop.window.onShown(resolve)`
(`window.ts:79`, `subscribe(SHOWN_EVENT, ...)`). If `show()`'s emit lands
between the `isShown()` answer and that subscription actually registering,
the event is gone and `whenWindowShown()` never resolves — which is exactly
what Lazify's launch screen is gated on
(`src/app/launch-screen.ts`'s `introPlayed`), so it hangs forever.

Mneme depends on the exact same `isShown()`/`onShown()` pair for its own
launch screen and usually wins the race, because its main-thread mount is
lighter. Lazify's is heavier (terminal/sidebar/agent setup), so it loses the
race consistently rather than occasionally — that's the "Mneme is smooth,
Lazify is laggy" difference, not a CSS problem.

## What Lazify needs

- `isShown()` (or the `window-shown` emit) can't leave a caller permanently
  stuck when it answers `false` a moment before the window is actually
  shown. Either:
  - make the Rust side buffer/replay the last `window-shown` emission to a
    listener that subscribes after it fired (a "shown" latch, mirroring
    what `awaiting` already tracks), or
  - have the JS side subscribe to `onShown` **before** calling `isShown()`
    (subscribe first, then check-and-resolve, then unsubscribe if it
    already happened) so there's no gap between the two round trips.
- Whichever fix lands, `desktop.window.isShown()` immediately followed by
  `desktop.window.onShown()` must be safe to race against `show()` running
  on a busy main thread, with no dependency on how fast the caller's own
  page finishes mounting.

## Acceptance

- With an artificial main-thread stall inserted before `ReactDOM.render`
  (or equivalent), `whenWindowShown()` still resolves.
- Lazify's launch screen intro plays and dismisses reliably in `tauri dev`,
  not just in a plain browser tab.
