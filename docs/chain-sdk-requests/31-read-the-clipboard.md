# 31 — Read the clipboard (text and images)

## What the app needs

Pasting into an agent terminal (Cmd/Ctrl+V, right-click) must insert the
clipboard immediately, for text and for a copied screenshot alike. The app
needs to read what is on the clipboard: its text, or its image as PNG bytes.

## Why it is needed (Electron proof)

Electron Lazify reads `clipboard.readText()` and `clipboard.readImage()` in its
main process, synchronously and without any prompt. The terminal pastes the
text, or a saved screenshot's path, with no visible delay.

## Why existing capabilities do not cover it

- `navigator.clipboard.readText()` in the page: WebKit may show its own small
  "Paste" bubble before it returns. Not verified on this build.
- Lazify's current screenshot path (`src/platform/system.ts`,
  `saveClipboardImage`) spawns `osascript` and writes a temp file on every
  screenshot paste. It is slow and macOS-only.

## Not part of this request

Writing to the clipboard, clipboard-change events, rich text/HTML, file lists.
How the terminal turns an image into something an agent can open stays the
app's job.

## Platforms

macOS needed now. Windows: not verified.
