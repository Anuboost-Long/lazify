# 43 — No empty strip above the page in macOS full screen

## What the app needs

In full screen the page should start at the top edge of the screen, with no band
above it.

## Why it is needed

2026-12-20, owner screenshot: after entering full screen, a black band and a
dark band about 40 css px tall sit above the whole window, across the sidebar
and the main area. The sidebar's border and the Run button start below it.

## What was checked in the app

The band spans the sidebar and the main area, so it is above the page, not drawn
by it. The app's only top spacer is the sidebar strip, sized by
`--chain-title-bar-height` with a 12 px minimum (`Sidebar.tsx`); the breadcrumb
bar is inside the main column. Nothing in the app reacts to
`data-chain-full-screen`. Not verified: what exactly reserves the band (window
config `titleBarStyle: overlay`, `titleBarSize: medium`, or Chain's window
handling). The app was not rerun with other window settings.

## What the app asks for

Needs, not a design: in full screen, with `overlay` and `titleBarSize: medium`,
the webview fills the screen. If this is expected behaviour, say which window
option avoids it.
