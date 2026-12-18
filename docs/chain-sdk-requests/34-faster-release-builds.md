# 34 — A faster way to build the app

Status: **Sent and shipped 2026-12-18** as `chain build --fast`. No build time was
measured before sending, or yet after: time `chain build` against
`chain build --fast` the first time the new app is built.

## What the app needs

`chain build` takes a long time, and it pays that time again after a one-line
change. The app needs a way to produce a working, installable build quickly
(for checking a change in the packaged app), separate from the slow build used
to ship.

Concretely, one of:

- a build mode, for example `chain build --fast`, that skips the expensive
  optimisation and still produces the `.app` and `.dmg`; or
- a setting in `package.json` `"chain"` that picks the optimisation level
  for release builds, so an app can choose speed over size and runtime speed.

The shipping build stays as it is.

## Why it is needed

The generated native project sets the Rust release profile to the slowest
combination available (`.chain/native/Cargo.toml`, written from
`chain-sdk/packages/cli/templates/native/Cargo.toml`):

```
[profile.release]
codegen-units = 1
lto = true
opt-level = 3
panic = "abort"
strip = true
```

`lto = true` with `codegen-units = 1` compiles and optimises the whole program as
one unit, and re-links all of it on every build. This app's `Cargo.lock` lists
658 crates, so even a small change pays most of that cost again. Edits to
`.chain/native` are overwritten on every run, so the app cannot change this
itself.

The app already avoids most builds by testing in `npm run dev`. The packaged
app is still needed when something only shows there, for example the installed
app running an older swarm server than the code on disk.

## What was checked (2026-12-18)

- The profile above, read from the generated `Cargo.toml` and the template.
- The crate count, from `.chain/native/Cargo.lock`.
- The build cache is `~/Library/Caches/chain/target` (2.4 GB).
- **Not measured**: no build was timed. Before sending, time a `chain build`
  (whole command, and the Rust step alone) so the request can state real
  numbers.

## Not asked for

No change to the shipping profile, and no change to what `chain dev` does.
