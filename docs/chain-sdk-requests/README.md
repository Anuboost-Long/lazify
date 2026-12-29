# Chain SDK capability requests

Native features Lazify needs from Chain SDK (`../../../chain-sdk`). Each file
follows the same format as Mneme's requests, and Chain's
`docs/CAPABILITY_WORKFLOW.md` explains what Chain does with one.

Each request:
- names a **real** need, with the Electron code that proves it (Chain rule 7),
- says what is **not** part of the request,
- explains why existing capabilities do not cover it, quoting their contracts,
- asks for primitives, never Lazify features. The contract's shape is
  Chain's decision (rule 2),
- surveys macOS and Windows honestly, saying "not verified" where that is true.

| # | Request | Status |
| --- | --- | --- |
| 01 | [Work inside folders the user chose](01-project-folder-access.md) | Shipped on macOS 2026-10-09, as `desktop.folders` |
| 02 | [Tell the app when files in a folder change](02-file-change-events.md) | Shipped on macOS 2026-10-09, as `desktop.folders` `watch()` |
| 03 | [Run a process in a chosen folder, with extra environment variables](03-process-working-directory-and-environment.md) | Shipped on macOS 2026-10-09, in `process-runner` |
| 04 | [Interactive terminal sessions that outlive a page reload](04-terminal-sessions.md) | Shipped on macOS 2026-10-09, as `desktop.terminal` |
| 05 | [Tell the app whether a local TCP port is free](05-local-port-availability.md) | Shipped on macOS 2026-10-09, as `desktop.ports` |
| 06 | [Folders the app owns, with real paths its processes can use](06-app-owned-folders.md) | Shipped on macOS 2026-10-09, as `desktop.folders.appFolder` |
| 07 | [Get the user's attention when the app is in the background](07-attention-alerts.md) | Shipped on macOS 2026-10-09, as `desktop.attention`; click path unverified |
| 08 | [Zoom the app's page](08-page-zoom.md) | Shipped on macOS 2026-10-09, as `desktop.pageZoom` |
| 09 | [Keep the Mac awake while an agent works](09-keep-awake.md) | Shipped on macOS 2026-10-09, as `desktop.keepAwake` |
| 10 | [Declare single read-only files](10-declared-read-only-files.md) | Shipped on macOS 2026-10-09: a declared entry may be a file (kind "file"); verified in the app |
| 11 | [The window's starting size, minimum size and title](11-window-size-and-title.md) | Shipped on macOS 2026-10-10, as `chain.window` `size`, `minSize`, `title`; verified in the app |
| 12 | [Tab reaches every button and link](12-tab-reaches-every-control.md) | Shipped on macOS 2026-10-10, as `chain.window` `tabFocus`; verified in the app |
| 13 | [`chain dev` starts when port 1420 is taken](13-dev-server-port-in-use.md) | Shipped 2026-10-10 in `chain dev`: steps to the next free port for Vite and the window; two apps at once not yet seen |
| 14 | [Copy a folder across volumes](14-copy-a-folder.md) | Sent and shipped 2026-10-11: `desktop.folders.move()` copies when it crosses volumes (links and modes kept); cross-volume not yet tried from Lazify |
| 15 | [Launch a program that outlives the app](15-launch-an-app-that-outlives-lazify.md) | Sent and shipped 2026-10-14 (chain-sdk working tree): `desktop.processRunner.launch(command, args)`, in its own session; `chain update` run. Not yet seen from Lazify: an editor surviving a quit |
| 16 | [Process output that keeps every byte](16-byte-exact-process-output.md) | Sent and shipped 2026-10-14 (chain-sdk working tree): `run(…, { output: "bytes" })` gives `Uint8Array` chunks; text mode no longer splits a character; `chain update` run |
| 17 | [Download and unpack a package Lazify can run](17-install-a-downloaded-package.md) | Sent and shipped 2026-10-14 (chain-sdk working tree) as a new capability, `desktop.packages`; `chain update` run. Both engines installed from Lazify |
| 18 | [An embedded, isolated web view inside the app's own window](18-embedded-browser-view.md) | Contract drafted 2026-10-16 as `desktop.browserView` (chain-sdk `agent-docs/capabilities/browser-view/CONTRACT.md`); macOS implementation under way. Reviewed by Lazify: fits, with two asks sent (an `inspectable` option for the preview's devtools, and documenting the right-click menu). Running script in a view stays out — a later request for media PiP and Lazy Shield's cosmetic half |
| 19 | [Trust a self-signed certificate on a loopback request](19-loopback-tls-trust.md) | Sent and shipped same day 2026-10-15, as `trustLoopbackCertificates` on `desktop.http.request()`; verified from Lazify against a real self-signed localhost HTTPS server, in the app |
| 20 | [An `appleEvents` app permission](20-apple-events-permission.md) | Sent and shipped 2026-10-16 as the `appleEvents` key in `chain.permissions`; ticket 033's Finder layout verified in the app after the owner's grant |
| 21 | [Filter and script the pages in an embedded view](21-filter-and-script-embedded-pages.md) | Sent and shipped 2026-10-17 on `desktop.browserView` (rules, page scripts, `ask()`, `runInFrames`, `allowPictureInPicture`); used by tickets 042 (media PiP) and 043 (Lazy Shield), verified in the app |
| 22 | [Update the app in place](22-update-the-app-in-place.md) | Sent 2026-10-17: check, download, install-and-relaunch on ad-hoc signed builds (D-4, D-6). Shipped 2026-10-17 as `desktop.updates`, verified by chain-sdk with live updates; `chain update` run; ported in ticket 044. Ad-hoc builds lose granted permissions on every update; a self-signed certificate keeps them |
| 23 | [A page in a small window that floats above everything](23-floating-page-window.md) | Sent 2026-10-17: the browser's and preview's "keep this page on screen" window, on their sessions, with navigation decisions and Lazy Shield. Queued after 22. 2026-10-21: built as `browserView` `floating`, verified by chain-sdk except three hands-on checks; not committed yet. 2026-10-23: ported in ticket 045 against chain-sdk's working tree; opened, re-pointed and closed in the app |
| 24 | [A moved native project must not keep a stale build cache](24-moved-native-project-stale-build-cache.md) | Sent and shipped 2026-10-21: every prepare drops build-script runs left from before `released/` moved (124 cleaned here, `chain-inspector.json` kept), and the failure summary now repeats the Cargo `error:`, not Tauri's wrapper. `chain update` run; `npm run build:mac` verified, universal `.app` and `.dmg` built |
| 25 | [One `release/` folder with only the built app and its installer](25-release-folder.md) | Sent and shipped 2026-10-23 (chain-sdk `1bcfbf4`): `release/` holds only this build's `.app` + `.dmg` (Windows: `.msi` + setup `.exe`), stale bundles cleared before each build, update feed in `release-updates/`. `chain update` run; `npm run build:mac` verified, `release/` has `Lazify.app` and the universal `.dmg` only. Windows not verified |
| 26 | [`release/` split by architecture, every Mac architecture from one build](26-release-per-architecture.md) | Sent and shipped 2026-10-23 (chain-sdk `1bcfbf4`): `release/<os>-<arch>/`, each build refills only its own folder; `build:mac` is now `chain build --target macos-all` (universal, then arm64 and x64 reusing its dependencies). `chain update` run; verified: all three folders, each `.app` the right architecture. Windows not verified |
| 27 | [App menus and popovers over an embedded page](27-app-menus-over-an-embedded-page.md) | Sent and shipped 2026-10-24 (chain-sdk working tree) as `desktop.browserView.setCutouts()`. Wired in `useCoverGuests`: a panel's box is cut out of every view instead of hiding it, and panels close on window blur since a click in the page never reaches the app. Not yet seen by eye over a live page |
| 28 | [Render the app's page at the display's refresh rate](28-render-at-the-display-refresh-rate.md) | Sent and shipped 2026-10-24 (chain-sdk working tree) as `chain.window.frameRate: "display"`, set in package.json. Before: 496 frames in 8 s on a 120 Hz display. Needs a `chain dev` restart; after-trace not yet run |
| 29 | [Compile only the capabilities an app uses](29-compile-only-the-capabilities-an-app-uses.md) | Sent and shipped 2026-10-24 (chain-sdk working tree): speech, tts, embeddings, audioRecorder, vision and share are opt-in; `chain build` detects `desktop.<name>` in src/ (override with `chain.capabilities`). chain-sdk measured Lazify cold aarch64: 392 → 323 crates, 203 s → 168 s, Lazify.app 35 MB → 14 MB, .dmg 17 MB → 8.9 MB. No `chain update` needed; not yet built here |
| 31 | [Read the clipboard (text and images)](31-read-the-clipboard.md) | Sent and shipped 2026-12-09 as `desktop.clipboard` (`readText`, `readImage`, PNG bytes); `chain update` run; ported to terminal paste. macOS privacy prompt for a real screenshot copy not yet checked |
| 32 | [Live speech transcription from the microphone](32-live-speech-transcription.md) | Sent 2026-12-17 and accepted by chain-sdk-03 as an extension of `desktop.speech`: `listen()` returning a session with `onResult`, `stop()`, `cancel()`, `onEnd`; macOS first, contract draft, nothing implemented yet. Push-to-talk with `desktop.speech.transcribe` on a saved recording works without it |
| 34 | [A faster way to build the app](34-faster-release-builds.md) | Sent and shipped 2026-12-18 (chain-sdk working tree) as `chain build --fast`: lto off, 16 codegen units, opt-level 1, incremental, own cache `.cached/fast/`; still makes the `.app` and `.dmg`, writes no update feed. `chain update` run (nothing to merge). No build timed yet, by chain-sdk or by us |
| 36 | [Speech that starts playing before the whole text is spoken](36-streaming-speech-synthesis.md) | Sent 2026-12-18 |
| 37 | [Speak with community character voice models](37-character-voice-models.md) | Sent 2026-12-19. Part 1 shipped the same day (chain-sdk working tree, uncommitted): `desktop.models.install` takes `files`, and `desktop.tts` has a `piper` config for a voice as its author published it; `chain update` not run, not yet used from Lazify, never tried with an author-published voice. Part 2 (voice conversion, Ultron) deferred: the only model is a PyTorch `.pth`. Model provenance is still open |
| 38 | [Speak in the voice of a short reference recording](38-speak-in-a-voice-from-a-reference-recording.md) | Sent and shipped 2026-12-19 (chain-sdk working tree, uncommitted): `zipvoice` and `pocket` configs and `reference` on `desktop.tts`. Run end to end on real models (Pocket about 6x faster than real time, ZipVoice about real time); owner rated one Pocket output the best voice so far. `chain update` not needed. Not yet used from Lazify |
| 39 | [Make speech from a reference recording repeatable and tunable](39-repeatable-cloned-speech.md) | Shipped 2026-12-19 (chain-sdk working tree, uncommitted): `seed`, `temperature` and `numSteps` on `desktop.tts` for Pocket cloning; same seed gave identical audio on this Mac. Engine reads only the first 10 s of a reference (not exposed). Not yet used from Lazify |
| 40 | [Install a model from files the user already has](40-install-a-model-from-a-folder.md) | Drafted 2026-12-19 |
| 41 | [Keep the build caches of all Chain apps small](41-keep-build-caches-small.md) | Sent 2026-12-20; built in chain-sdk's working tree: a 10 GB total bound across apps (least recently used first), `chain clean --all` for every registered app, `clean:rust`. Shared release cache investigated and left out. Not run on real caches or Windows |
| 42 | [Let the app tune how varied a trained voice sounds](42-vary-trained-voice-delivery.md) | Drafted 2026-12-20 |
| 44 | [Long-running piped programs that outlive a page reload](44-piped-programs-that-outlive-a-reload.md) | Drafted 2026-12-25, not sent; waits for the go-ahead on `docs/features/agent-chat-mode.md` |

Overlap with Mneme: request 01's read-only allow-list design fork would also
answer Mneme's request 11 (`external-file-read`).

Planned and not yet written: importing Electron data, notifications,
keep-awake, keychain secrets, ports and process stop, language-server stdio,
archive unpacking, tracker/ad blocking and media PiP for the browser view
(request 18), the app menu and zoom. See `../rewrite/01-capability-inventory.md`.
