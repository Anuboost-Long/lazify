# Voice import

Status: built and unit-tested for `clone` packs, not tried live (needs `chain update`,
a rebuilt app and the Pocket download). `trained` packs are built and unit-tested too, and need a rebuilt Chain app (request 40) to try live. Replaces the built-in character voices removed on
2026-12-19 (`assistant-replies.md`, "Voices cleared").

## First voice (2026-12-19)

The owner's pick after listening to every cloned take: Pocket int8, reference A
(a 21.8 s clip joined from several lines of one speaker; Pocket reads only its first
10 s), `seed: 3`, default temperature. Files: `A-line-a-default-seed3.wav` and
`A-line-b-default-seed3.wav` in the scratchpad `voice-clone/ultron/pocket-tuned-out/`.
The same seed gives the same audio on this Mac (request 39), so these settings are
what a clone voice pack stores: `engineOptions: { seed: 3 }`. Temperature 0.4 scored
lower word error in a 5-seed sweep but was not the owner's choice. The reference
clip stays outside the repo; the owner supplies it.

## Why

The owner listened to every ready-made route (Kokoro with effects, a community
Piper Jarvis voice) and rejected them. A voice that suits is made outside Lazify,
by cloning from a reference recording (Chain request 38) or by training in a
separate project. Lazify must not carry character- or training-specific features
that only some users use, so it only **imports** a finished voice and speaks with it.

## Behaviour

- Settings > AI assistant has "Import a voice": the user picks a voice pack folder;
  it appears in the voice list; the user selects it; the assistant speaks with it.
- Remove deletes the imported voice and its stored files. The plain voice (George)
  stays and is the fallback.
- Nothing about any person or character is hard-coded or shipped in the repo.

## Voice pack format (version 1)

A folder holding `voice.json` and its files, plain data only (no scripts, pickles
or `.pth`, no symlinks).

`voice.json`: `version` (1), `kind` (`"clone"`; `"trained"` is reserved), `name`
(1 to 40 characters), `language` (like `en-GB`), `license` (the owner's statement of
the recording's terms), `reference` (the recording's file name), and optionally
`seed` (whole number 0 to 2147483647) and `credit` (text shown under the voice).

- `effect` (optional, any kind): a treatment applied while the voice plays, made of
  `eq` (up to 8 bands of `type` lowshelf, highshelf or peaking, with `hz` 20 to 20000,
  `db` -24 to 24 and optional `q` 0.1 to 10), `ring` (`delayMs` 0.5 to 20 and `mix` 0
  to 1: a delayed copy of the signal at one and two times the delay, which rings at
  multiples of 1/delay and sounds metallic), `drive` (0 to 1) and `levelDb` (-24 to 6).
  A limiter always follows, so a pack cannot clip. Out-of-range values refuse the
  pack. Lazify ships no effect of its own; the numbers live in the pack. The
  fallback player (used only if streaming fails) plays without the effect.
- `kind: "clone"`: the recording is a WAV, MP3, M4A, FLAC or OGG file under 20 MB
  (the engine reads its first 10 s). The engine is always Pocket, so there is no
  `engine` field yet. The engine weights are not in the pack: Lazify downloads the
  official Pocket int8 pack once (98 MB, pinned by size and SHA-256, CC-BY-4.0),
  shared by every clone voice. Nothing in the pack is hashed: the recording is the
  user's own file.
- `kind: "trained"` (2026-12-19): a model made by the separate training project, in the
  form `desktop.tts` loads for `vits`. Extra `voice.json` fields: `model` (a `.onnx` file
  name), `tokens` (a `.txt` file name), `dataDir` (the pronunciation data folder, for
  example `espeak-ng-data`) and `sampleRate` (whole number, 8000 to 48000); no `reference`.
  Layout: `voice.json`, the model, the tokens file and the folder's files, with paths
  relative to the pack (no leading `/`, no `..`, no backslashes). Refused with "bad-model":
  a missing model, tokens file or data file, any `.py .pth .pt .pkl .pickle .sh .js .exe
  .dll .dylib .so` file, a model over 250 MB, or more than 1,000 files. A per-file SHA-256
  list (Chain request 40's integrity manifest) is not in the format yet.
  `parseVoicePack` returns the draft and its files. A trained pack only imports from a
  folder (Choose folder, or a dropped folder), because the install needs the folder's
  grant: from picked files it is refused with "trained-needs-folder". The grant is kept
  until the install ends and then revoked, success or failure (`importVoiceFiles(files,
  folderId)`). The install (`importTrainedVoice` in `src/platform/tts.ts`) hashes every
  listed file with SHA-256 (`crypto.subtle`), calls
  `desktop.models.install({ id, local: { folderId, files } })` (Chain request 40, built in
  chain-sdk; the id is the voice's id), and stores a voice record with the model id, its
  installed size and `{ type: "vits", model, tokens, dataDir }`. Speaking passes the
  model id and that config with no `voice` and no `reference`. Remove calls
  `desktop.models.remove`. A trained voice is installed at import, so it shows "Use this
  voice" straight away. The first pack is the training project's
  `export/ultron-ep30` folder (Piper/VITS, epoch 30, 22,050 Hz) with a `voice.json`.
  Folders: Choose folder (`desktop.folders.pick({ files: false })`) and a dropped folder
  are read by listing the folder recursively (`desktop.folders.list`) and `readBytes`
  (250 MB cap per file, at most 1,000 files, else the import fails), naming each file by its
  path inside the folder. A dropped folder wins over any files dropped with it.
  Not tried live: it needs the Chain app rebuilt with request 40 (`npm run dev`), then
  Settings > AI assistant > Import a voice > Choose folder.

## Chain SDK

- Request 38 (shipped): speaking from a reference.
- Request 39 (drafted): repeatable output and engine settings.
- Request 40 (drafted): installing a model from a local folder. Blocks `trained`
  packs, and storing a clone voice's reference, unless Lazify keeps the reference
  with `desktop.files` instead (then 40 is needed only for `trained`).

## Metallic voices (2026-12-19)

A cloned voice keeps the speaker but not the processing of the source (the game's
Ultron has a metallic layer the clone lacks). Measured on the owner's source against
Pocket's output: the source has extra fine structure at 2.0 ms and 4.0 ms (a comb
delay near 2 ms) and a different tone balance (less 125 to 400 Hz, more around 900 Hz
and 6.3 kHz). The owner heard the untreated Pocket takes (seed 3) as "close, but not
metallic", and wants only the metallic layer added, so the first effect is `ring`
alone with no tone change.

## How it works

- Settings > AI assistant > Voices > **Import a voice** opens a window (`BaseModal`,
  `ImportVoiceModal.tsx`) with a dashed drop area, a **Choose files** button and Cancel.
  Choose files opens the system file picker (`desktop.files.pick`, several files); the
  user picks `voice.json` and its recording together. Cancelling the picker leaves the
  window open. A pack that fails is refused with what to fix (six messages, shown in the
  window) and nothing is stored; success closes the window and lists the voice.
- The files can instead be dragged onto the window while Settings > AI assistant is open
  (`desktop.folders.onDrop` and `onDrag`, no Chain request needed). The drop area says
  "Drag voice.json and its recording here" and turns accent-coloured with "Release to
  import" while files are dragged over the window. A drop works with the window closed
  too: a failure reopens it with the message. Each dropped file is read with `readBytes`
  (cap 21 MB, so an oversize recording is refused by the parser's 20 MB rule or by the
  read) and its grant is revoked straight away, so nothing stays granted. Subscriptions
  exist only while the section is open.
- The recording is stored with `desktop.files.write`; the voice record (id, name,
  language, file reference, seed, credit) is kept in `localStorage`
  (`lazify.imported-voices`). Voice ids are the name's slug plus six random characters.
- The new voice shows "Download" until Pocket is installed (one shared download), then
  "Use this voice". Its credit text is listed under it.
- Speaking passes `reference: { file }` and `seed`, never `voice` (Chain rejects both
  together). Remove deletes the voice record and its stored recording; the Pocket
  download stays for other voices. Removing the voice in use turns spoken replies off,
  as for any voice.
- Code: `lib/assistant/say/voice-pack.ts` (pure parsing), `src/platform/tts.ts` (pick,
  import, catalogue, speaking), `spoken-replies.ts` (`importVoicePack`),
  `AssistantSection.tsx` (button, list, errors). Tests: `voice-pack.test.ts`,
  `tests/platform/tts.test.ts`, `assistant-section.test.tsx`.

## Code (original plan)

`src/platform/tts.ts` stays the only `@chain/sdk` caller for speech. The catalogue
becomes dynamic: the plain voice plus imported packs. A cloning voice speaks with
`reference` and no `voice` number (Chain rejects both together).
`lib/assistant/say/spoken-replies.ts` and `AssistantSection.tsx` already hold the
voice list, status and Download/Use/Remove actions and would take the import.

## Acceptance criteria

1. Importing a valid clone pack lists the voice and speaks with it, streamed
   (unit-tested up to the SDK call; the sound itself is not tried live).
2. A pack with a missing file, a wrong hash, an unknown `kind` or a disallowed
   file type is refused with what to fix, and nothing is kept.
3. Removing an imported voice deletes its files and, if it was in use, falls back
   to the plain voice.
4. The Pocket credit text is shown where the voice is listed.
5. Typecheck and the covering tests pass.

## Not in scope

Training, recording references, or any catalogue of voices.

## Open

- A live run of a trained voice (install, speak, remove) after the Chain app is rebuilt.
- Progress while a large trained pack is copied; the import window shows none.
- Whether a reference pack is imported through `desktop.files` (pick + write) or
  needs request 40.
