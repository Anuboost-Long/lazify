# lazify-chain — Agent Memory

This is the Chain SDK rewrite of Lazify. The Electron app in `../lazify`
stays untouched and keeps shipping until this app reaches parity. Treat it
as the reference to compare against, not as code to edit from here.

lazify-chain consumes the Chain SDK (`@chain/sdk`) from the sibling `chain-sdk`
repo. It must never import Tauri, Rust, or any native/OS API directly —
only `@chain/sdk`. See that repo's `AGENTS.md` and `docs/ARCHITECTURE.md`
for the rules this app has to follow, and
`agent-docs/capabilities/<name>/CONTRACT.md` for what each capability
actually does.

## Current state

This is the scaffold produced by `chain init`:

- Tauri + React + TypeScript (via `create-tauri-app`) — a real native
  runtime, not just a browser page. `npm run dev`/`npm run build` run
  `chain dev`/`chain build`, which wrap the real `tauri dev`/`tauri build`
  behind condensed output — this was deliberately changed from
  `create-tauri-app`'s default, where those names only ran Vite. Use
  `npm run dev:web`/`npm run build:web` for frontend-only iteration; keep
  those two script names — the native project's `beforeDevCommand`/
  `beforeBuildCommand` run them.
- The Tauri native project (Rust/Cargo side) lives at `.chain/native/`,
  not the usual `src-tauri/`, and is **generated**, like Next.js's
  `.next`: `chain dev`, `chain build` and `chain update` write it from
  chain-sdk's templates plus this app's `package.json`, every time. A
  deleted, stale or broken `.chain/native` comes back on the next run;
  edits there are overwritten. Native settings live in `package.json`
  `"chain"` (`window`, `permissions`, `readOnlyFolders`, `updates`,
  `capabilities`, ...),
  and the app's identity in `"chain.app"`: `name` and `identifier` —
  **never change `identifier`**, it decides where users' data is. The
  version is `package.json`'s own. Only `.chain/native/Cargo.lock` is
  committed (it pins crate versions); git ignores the rest. `chain
  dev`/`chain build` point Tauri at it via `TAURI_APP_PATH`, so running
  `tauri dev`/`tauri build` directly won't find it.
- `chain build` puts only what ships in `release/<os>-<arch>/` (e.g.
  `release/macos-arm64/`): the app and its installers (`.app` + `.dmg` on
  macOS), that folder replaced on every build. `--target macos-all`
  fills `macos-universal`, `macos-arm64` and `macos-x64` in one go. The
  update feed, with `chain.updates` set, goes to `release-updates/`. Its
  build cache is `.cached/`; `"chain": { "cache": false }` in
  `package.json` deletes that after each build. Both are git-ignored.
- Tailwind CSS v4, wired through `@tailwindcss/vite` in `vite.config.ts`.
  `src/styles.css` is the ported Lazify renderer's stylesheet: its `@theme`
  block defines Lazify's tokens (`bg`, `soft`, `text`, `muted`, `accent`,
  `border`, `success`, `warning`, `error`, …), backed by raw `--lz-*`
  values that switch with `data-theme` and `data-accent`. Use them as plain
  classes (`bg-soft`, `text-muted`, `border-border`). The renderer was moved
  from Tailwind 3 with Tailwind's upgrade tool (ticket 015).
- Imports from another folder start at `src/` with `@/`
  (`@/features/home/pages/HomePage`); imports in the same folder stay `./`.
  The alias is set in `tsconfig.json` (`paths`) and `vite.config.ts`
  (`resolve.alias`), and both must agree.
- The UI is the Electron Lazify renderer, ported folder for folder (D-1,
  ticket 015). Routing is the renderer's: a `HashRouter`
  (`src/app/router.tsx`) around the `<Routes>` tree in
  `src/routes/index.tsx`, inside `AppShell`. Paths live in
  `src/app/app-routes.ts`.
  - `src/routes/` — one husk per route (`HomeRoute.tsx`). A route owns
    the wiring only (`useParams`, data loading, app-wide state) and renders
    nothing but its feature's page.
  - `src/features/<feature>/pages/` — the actual UI, receiving data and
    callbacks as props. `components/`, `hooks/` and `lib/` beside it hold
    what only that feature uses.
  - `src/shared/ui/`, `src/shared/lib/`, `src/shared/providers/` — pieces
    used by more than one feature.
  - `src/platform/` — the **only** code that calls `@chain/sdk`. Each file
    wraps one capability (filesystem, processes, terminals, storage) behind
    an app-shaped function. Features never import `@chain/sdk` directly,
    so a capability change touches one file.
  - `src/platform/lazify.ts` is the `globalThis.lazify` bridge the ported
    renderer calls, typed by `src/platform/lazify-api.ts` (Electron's 217
    preload members, generated from its source). Ported groups map to
    `src/platform/` functions; the rest reject with "<name> isn't
    available in Lazify Chain yet" (subscriptions return a no-op
    unsubscribe). Porting a group means replacing its stubs there.
  - `src/app/` — the renderer's app shell (`AppShell`, sidebar, router).
  - `node/` — code that runs under the user's Node, not in the window:
    the formatter (Prettier), bundled by `npm run build:formatter` and
    run by `src/platform/formatting.ts` through `process-runner`
    (ticket 024).
  - Electron main-process code the renderer needs lives in
    `src/shared/lib/<same path as src/main>`. Files there that only hold
    types extracted from a Node module are stand-ins until that module is
    ported with its feature.
  - Porting map from Electron Lazify: `src/renderer/features/X` →
    `src/features/X`, `src/renderer/shared` → `src/shared`,
    `src/renderer/app/routes` → `src/routes`, the `@renderer/` alias → `@/`,
    `@main/X` → `@/shared/lib/X` (prompts in `@/features/prompts/lib`).
    Anything that called `window.lazify.*` goes through `src/platform/`
    instead.
  - This is in-window routing, not Tauri's multi-window API. Separate OS
    windows would be a deliberate later choice.
- Lazify's icon: `asset/app-icon.svg` is Electron Lazify's
  `build/app-icon.svg` (see its `build/BRAND.md`; the in-app mark is the
  ported `Logo`), and `asset/icons/` is the desktop set generated from it.
  `chain dev`/`chain build` copy them into the generated
  `.chain/native/icons/`, where Tauri's bundler reads them.
- `website/` is the standalone Next.js product site, copied from Electron
  Lazify's `website/`. It has its own `package.json`; run it with
  `npm run dev:website`. For changes limited to it, run only its own
  `npm run typecheck` and `npm run build`, not the app's.
- Code Atlas (Tools → Code Atlas) has its own feature-scoped rules and
  roadmap in `src/features/code-atlas/AGENTS.md`. Read it before working on
  that feature. Its 3D models and their generator live in `asset/code-atlas/`.

- Agent accounts (several Claude/Codex logins, chosen when a session starts)
  have their own rules in `src/features/agents/AGENTS.md`. Read it before
  touching how agent sessions start or where they read history from.

## Tests and parity

- Vitest (`npm test`), with tests under `tests/` mirroring `src/`. It
  differs from Mneme's `node --test` on purpose: the Electron app's tests
  and snapshots are Vitest, so they port almost unchanged.
- Logic ported from the Electron app is pinned by a **golden fixture
  recorded from the Electron code**, never from the copy
  (`docs/rewrite/04-architecture-decisions.md`, A-4). Run `CI=true npm test`
  to check parity: with `CI` set, Vitest will not write snapshots. Never run
  `vitest -u` on a golden fixture. A deliberate change means re-recording it
  from Electron and noting the difference in `docs/rewrite/06-parity-matrix.md`.
- `npm run typecheck` checks the app and the tests.
- The rewrite plan, tickets and Chain SDK requests live in `docs/rewrite/`
  and `docs/chain-sdk-requests/`. Start from `docs/rewrite/README.md`.

## Feature development workflow

When implementing application features:

1. Start from the application's roadmap or requirement.
2. Create or update `docs/features/<feature>.md` before substantial implementation.
3. Record the feature's intended behaviour, relevant source locations,
   dependencies and acceptance criteria.
4. Use only `@chain/sdk` for native/platform functionality.
5. If a required Chain capability does not exist:
   - create `docs/chain-sdk-requests/<request>.md`;
   - describe what the application needs, not how Chain should implement it;
   - hand the request to the Chain SDK maintainers;
   - do not bypass Chain with Tauri, Rust or OS APIs.
6. After Chain provides the capability, complete the application feature.
7. Update the feature document with what actually shipped and which Chain
   capability/request it depends on.

## Staying in sync with chain-sdk

Run `chain update` from this app's root any time chain-sdk's templates
change. It does a real three-way merge (like git), not a reset — files
you haven't touched pick up the new template silently; files you've
edited merge cleanly if the changes don't overlap, or get real `<<<<<<< /
======= / >>>>>>>` conflict markers if they do (resolve those before
`npm install` or building). `.chain/baseline/` is the merge ancestor this
depends on — **commit it to git, don't delete or gitignore it**. It
covers the app-side files only; `.chain/native` is regenerated, never
merged.

## Replacing the icon

1. Replace `asset/app-icon.svg` with your own square SVG.
2. Regenerate the desktop set: `npx tauri icon asset/app-icon.svg --output asset/icons`
   (run from this app's root, after installing the Tauri CLI).
3. The next `chain dev`/`chain build` copies them into the native project.

## Next steps

- [x] Replace `Home`/`About` with real screens — this scaffold's pages
      are placeholders, not a design to keep.
- [ ] Do not add capabilities here speculatively. A capability only gets
      built in `chain-sdk` when this app has a real requirement for it
      (see `chain-sdk/AGENTS.md` rule 7).
- [ ] If this app ever needs genuinely separate OS windows (not just
      in-page routes), that's a Tauri multi-window decision to make
      deliberately — don't reach for it by default.
