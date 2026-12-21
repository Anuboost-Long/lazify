# 41 — Keep the build caches of all Chain apps small

## What the app needs

Disk use from Chain builds must stay bounded for a developer with several Chain
apps, without each app (or the developer) having to clean anything by hand. Today
it grows to tens of gigabytes. A Chain app's source and assets are a few MB; the
size is build output.

## What was measured (2026-12-20, one macOS machine, five Chain apps)

| Cache | Size |
| --- | --- |
| shared dev cache, `~/Library/Caches/chain/target` | 6.7 GB |
| `lazify-chain/.cached` (release cache) | 6.7 GB |
| `chronos/.cached` | 5.8 GB |
| `azure-data-studio/.cached` | 1.3 GB |
| `chain-sdk/target` (the SDK repo's own Rust workspace, before a manual clean) | 11 GB |
| `chain-sdk/apps/playground/.cached` + `.chain` | 2.6 GB + 2.4 GB |

About 30 GB in total, with no single cache past the limit below. Evidence of the
current behaviour: `chain-sdk/packages/cli/src/clean.ts` clears a cache only at
8 GiB, per cache, when `chain dev` starts or a `chain build` succeeds. The comment
there says cargo has no stable target-dir garbage collection. The limit was read
from the code, not run.

## Why existing behaviour does not cover it

- The 8 GiB limit applies to each cache on its own, so N apps can hold N times that
  with nothing ever triggering.
- Each app's release cache (`.cached`) holds its own compiled copy of the same
  dependencies. The dev cache is already shared, which is why it is one copy.
- Caches outside the tool's view (the SDK repo's own `target/`) are never checked.
- Nothing is measured across apps, so the oldest, unused cache is never the one
  cleared.

## What the app asks for

Needs, not a design (the shape is Chain's decision):

1. A bound on the **total** size of Chain build caches on a machine, kept without
   the developer acting. When over it, the least recently used cache goes first.
2. Compiled dependencies shared between apps' release builds, as the dev cache
   already shares them, if that is safe.
3. A way to clear every app's caches at once (today `chain clean` is per app).
4. A lower default limit than 8 GiB for any one cache, if the total bound alone
   does not keep it under a few GB.
5. A documented step, or a check, for repos that build Chain's own Rust crates
   (the SDK workspace's `target/`), which Chain's tool does not manage.

## What is not part of this request

- Changing how a build works, or its speed. A cleared cache recompiles; that cost is
  accepted.
- Deleting anything outside Chain's own cache folders, ever.
- Telemetry. The sizes above were measured by hand.

## Platforms

macOS measured as above. Windows: cache location is `%LOCALAPPDATA%\chain\cache\target`
in `nativeProject.ts`; sizes not measured, not verified.

## Not verified

- Whether apps with different Cargo features or Rust versions can share one release
  cache without conflicts. This is why item 2 says "if safe".
- The sizes on any machine other than this one.

## Status (chain-sdk, 2026-12-20)

Shipped in chain-sdk (`packages/cli/src/clean.ts`, `dev.ts`, `build.ts`):

1. **Total bound, 10 GB.** `chain dev` and a successful `chain build` record their
   cache in `registry.json` beside the shared dev cache; past 10 GB in total the
   least recently used caches are cleared (never the current one), via `cargo clean`
   so a running build's lock is waited for. Only the shared dev cache and an app's
   own `.cached` can be removed. One gray line says so. An app joins the registry
   the first time it runs `chain dev`/`chain build` on this version, so the old
   caches in the table are not counted until then.
2. **Release caches are not shared.** Release profile (`chain.panic`), Cargo
   features and Rust toolchain differ per app and change Cargo's hashes, so sharing
   would recompile anyway; one target-dir lock would serialise apps' builds; and
   `"chain.cache": false` deletes the whole folder.
3. **`chain clean --all`** now also clears every registered app's `.cached`.
4. **Per-cache default stays 8 GB:** the total bound already caps the sum.
5. **SDK `target/`:** `npm run clean:rust` at the chain-sdk root (manual, not automatic).

Tests: `packages/cli/test/cacheGc.test.mjs` (temp folders, fake remover).

Not verified: Windows paths; a real multi-app run (`cargo clean` of another app's
cache from `chain dev`, a real lock wait); the sizes on any other machine.
