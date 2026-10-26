# Launch screen

Source: the user asked for Electron Lazify's startup splash
(`../lazify/src/main/splash.ts`), but less plain, in the spirit of
Mneme's launch screen (`../mneme/docs/features/43-launch-screen.md`),
where the icon builds itself from its own parts (25 October 2026).

Electron's splash was a separate frameless window: the icon on a navy
card with a spinning ring, a pulsing halo, "LAZIFY" and a sweeping bar,
closed once the renderer had painted. Lazify Chain has one window, so
the launch screen covers that window instead.

## Behaviour

- From launch until the app has painted its first frame
  (`src/main.tsx`, two frames after React's first render, the moment
  Electron closed its splash), a launch screen covers the whole window:
  the navy Electron's splash and the window's startup background use
  (`#0b1220`, lighter toward the top), with a faint emerald grid fading
  out toward the edges.
- The intro starts the moment the window is visible, not once the app
  has loaded: `src/app/launch-screen.ts` is its own entry in
  `index.html`, ahead of `src/main.tsx`. It plays the icon's own story, "a
  continuous ribbon forms an open run symbol, bringing a workflow into
  one action" (`../lazify/build/BRAND.md`), in 2.65 s — the same total as
  Mneme's launch screen:
  1. the icon's navy plate rises in (0.52 s);
  2. three emerald points (projects, commands, agents) slide in through
     the ribbon's diagonal opening and vanish inside it (1.05 s);
  3. the ribbon fades in filled with its emerald gradient and a sheen
     runs across it, the "run" (0.88 s), while a soft glow comes up
     behind the icon;
  4. "Lazify" fades up below the icon (0.53 s).
- The app starts loading only once the intro has played
  (`introPlayed` in `src/main.tsx`): loading it and React's first render
  block the main thread, and an intro running alongside them froze on
  the grid, then skipped straight to the app. Stored zoom is applied
  after it too, so it can't rescale the intro mid-play.
- The intro always plays out fully. Once it has and the app has painted,
  the launch screen fades out (160 ms) and is removed.
- The launch screen is a drag region, so the window can be moved while
  loading.
- With reduced motion (the system setting; Lazify's own setting isn't
  loaded yet): no intro or fades, the finished icon and name are shown.
- It stays navy in the light theme, as Electron's splash did: the theme
  isn't known until the app has loaded its settings.

## Source

- `index.html` — the markup and CSS, inline, so it paints before any
  script or stylesheet loads. Only `transform` and `opacity` animate,
  each on its own element, so WebKit runs the intro on the GPU while the
  app boots on the main thread. The ribbon is one animated path in its
  own svg root — not two (a stroke outline plus a fill) sharing one:
  WebKit rendered a faint white border or lines around an svg root that
  shared its layer promotion across more than one animated path. An
  earlier version traced the outline before filling it; that effect is
  gone, not just reworked, for this reason.
- `src/app/launch-screen.ts` — starts the intro once the window
  appears; `dismissLaunchScreen()` waits for the intro, then fades.
- `src/platform/app-window.ts` — `whenWindowShown()`, over
  `desktop.window.isShown()`/`onShown`.
- `src/main.tsx` — dismisses it where Electron's renderer signalled
  ready.

## Chain dependency

The window capability's `chain.window.showWhen: "firstPaint"` (already
set in `package.json`) keeps the window hidden until the launch screen
has painted; `desktop.window.isShown()`/`onShown` say when it appeared.
No new request.

## Acceptance

- Launch shows the launch screen, plays the intro, then the app, with no
  empty frame in between.
- A fatal error still ends on `FatalErrorScreen`, not a stuck launch
  screen.
- Reduced motion: no animation.
- `npm run dev:web` (no native window): the intro plays at once.
