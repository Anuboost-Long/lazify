# 40 — Install a model from files the user already has

## What the app needs

Lazify will let a user import a voice that someone else made (a small voice pack
from a separate training project, or a reference recording plus settings). The pack
is a folder on the user's disk. The app needs to install such a folder as a model
under an id, so `desktop.tts` can use it like any downloaded model.

## Why it is needed

The owner's decision (2026-12-19): voices are made outside Lazify and imported, so
Lazify carries no character-specific features. Importing needs a local source;
nothing is downloaded.

## Why existing capabilities do not cover it

`desktop.models.install` (`agent-docs/capabilities/models/CONTRACT.md`): "`url` —
`https://` only", for one file or a `files` list of URLs. There is no local source.
`desktop.folders` reaches folders the user chose but does not put files into the
model store.

## What the app does not know

- How to keep the data-only and integrity guarantees when there is no URL and no
  published hash. The app can supply a manifest of file names and SHA-256s that the
  pack's author listed; whether that is enough, and what Chain verifies, is Chain's call.

## Not asked

- The contract's shape.
- Executing anything in the pack. Only plain data files, as today: no pickles,
  `.pth`, scripts or symlinks.
- A catalogue or any download.
