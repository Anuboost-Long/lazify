# Code Atlas

**Switched off for launch (2026-12-25).** `codeAtlasEnabled` in
`src/shared/lib/features.ts` is `false`, which hides the sidebar page, the ⌘7
shortcut and its Settings row, both routes, and the assistant's two Atlas
screens. The code and tests stay. Set it to `true` to bring everything back.

Code Atlas is a main sidebar page (`/atlas`, ⌘7; the old `/tools/code-atlas`
address redirects). It shows a project as an isometric 3D city, so a
developer new to a repository can see its architecture, move through its
folders, and reach the code behind every connection. The roadmap, rules and
phase status live in `src/features/code-atlas/AGENTS.md`.

## Blueprint pivot (Phase 0 audit, 2026-11-01)

`code-atlas-blueprint-pivot.md` replaces the city / building / floor presentation
with one blueprint language at every level: **root → folder → file → symbol**.
Navigation state is unchanged and is reused: the world is the root blueprint,
`sceneId` is the folder blueprint, `view.studio` is the file blueprint.

**Flag.** `blueprint-first` (`lib/atlas-flags.ts`), on by default. To roll back to
the city and cutaway building, run `localStorage.setItem("lazify-code-atlas-ui", "legacy")`
and reload. There is no visible toggle: the two are not meant to compete as primary modes.

**What still assumes the city, building or floors** (kept for the legacy path and
to remove only after owner approval, Phase 5):

- `components/world/AtlasWorld.tsx`: three scene branches (world, building, studio), `NightCity`, `NeonBloom`, floor chips, roof label, the building camera.
- `DistrictSite`, `WorldPlatform`, `DistrictRoads`, `NightCity`, `BuildingScene`, `DistrictBlueprint`, `FileTower`.
- Every `buildingOf` / `floorIdOf` consumer: `FolderPanel`, `AtlasMinimap` (city tile map and floor bars), `use-atlas-navigation` (keyboard siblings), `CodeAtlasPage` (back-button return label, explorer-fold effect).
- Journeys still draw on `DistrictBlueprint`; Trace is Phase 4 and stays on the legacy layout.
- Regression baseline: the reducer tests, `tests/features/code-atlas/page-smoke.test.tsx`, and the baseline screenshot of the city (sample project) in the Phase 0 report.

### Blueprint pivot: Phase 1 status (synthetic data)

Built on the sample project, behind the `blueprint-first` flag (on by default):

- **Root, folder and file blueprints** share one board and one artifact kit. Root: the project core with an artifact per top-level folder (and the root files as one virtual collection). Folder: its real subfolders and its files (one by one when there are about 12 items or fewer, otherwise by role as virtual collections). File: a station per kind of thing it holds.
- **Bounded**: at most 9 artifacts; the rest gather under "More groups", which lists them. Every file is on exactly one item (tested, including a 1,000+ file folder). Real folders are tagged "Folder", virtual groups "Collection".
- **Interaction**: click selects (inspector opens, no camera travel); double-click or Enter enters; arrow keys cycle the scope's items; Back and the breadcrumb return to the same selection; search opens a file directly; reduced motion makes the camera snap.
- **Backdrop**: the deep navy night the map always had: a dark floor with a faint grid and a scatter of stars that drift upward (they hold still under reduced motion), and no buildings (`blueprint/Backdrop.tsx`). Three draw calls; the scene redraws at 30 fps for the drift. Blueprint scenes render at up to 2x pixel density, with crisp edge lines on every artifact part.
- **Artifacts are prototypes** built from primitives (16 distinct silhouettes). The contract for replacing them with authored GLBs is `asset/code-atlas/blueprint/README.md`.
- **Not in Phase 1**: real-project verification (Phase 2), flow/dependency overlays and journeys (Phase 4; journeys still draw on the legacy layout), the minimap (hidden; the city map has no blueprint meaning), art polish (Phase 5). The city and the cutaway building are still in the code, only reachable through the rollback flag, until the owner approves removing them.

## Real projects

- The project button in the top bar lists your synced projects, plus the
  sample city. The choice is remembered; by default it's the project the rest
  of Lazify has open.
- A project is scanned through Chain (`desktop.folders`), with a progress bar
  on the stage. Scans are kept for the session, so switching back is instant.
- **Skipped:** dependency folders, build output and caches (`node_modules`,
  `dist`, `.chain`, `.vite`, `release`, `target`, …), any folder the project's
  `.gitignore` names, type declarations, minified files and files over 400 KB.
  At most 3,000 source files are mapped, shallowest first.
- **`.env` files** appear by name only. Their contents are never read.
- **Districts** are the project's own top-level folders, exactly as they are on
  disk (`docs`, `public`, `src`, …), plus the project itself for loose files at its
  root. Nothing is split or folded: a big folder such as `src` stays one district,
  and its subfolders are the floors of its building (the biggest eight get a floor,
  the rest share a "More folders" floor). A district's role is guessed from its
  folder name; one that says nothing is "unknown" and drawn grey.
- **Facts mapped:** files, folders, exported symbols with line ranges, and
  imports between files, each with the line it's written on. Relative and `@/`
  imports are verified; other path matches are inferred; package imports are
  counted, not drawn; imports that can't be resolved are reported under "Not on
  the map". Calls between functions are not traced.
- "Open source file" opens the file in Lazify's editor at its first symbol.

## Agent tools (MCP)

The "Agent tools" button turns on an MCP server for coding agents, the way
Mneme exposes its workspace. It runs on Chain's `desktop.agentServer` (reachable
only from this machine) and every request must carry a random per-session
token. The panel shows a ready-made `claude mcp add` command, the raw address
for other clients, and the latest calls with their outcomes.

- **Read:** `atlas_overview`, `atlas_find`, `atlas_inspect` (symbols and
  imports both ways, each with `path:line`), `atlas_folder`.
- **Write, off by default** ("Let agents add to the map"): `atlas_describe`
  adds a note to a district, folder or file; `atlas_record_journey` records a
  request's path. A hop the scan already found keeps its evidence; any other hop
  is inferred. Agent additions are labelled as the agent's in the map and the
  dock, never replace scanned facts, and last until Lazify quits.

## Building view

The full spec is `docs/features/code-atlas-building-ux.md` (City → Building →
Floor → File → Source). What shipped, against it:

| Spec item | Status |
| --- | --- |
| City keeps its look; click selects a district, double-click / Enter / "Enter district" goes in | Done |
| Back returns to the same city camera, and the same plot stays selected | Done (camera restored; the 3D camera for a floor isn't saved) |
| One cut-away building per district, floors = real subfolders | Done |
| Floors bounded (8), folders beyond that gathered on a "More folders" floor, no file hidden | Done; unit-tested that every file is on exactly one floor or in the lobby |
| Flat folder split by file role (tests, hooks, components, …); ≤ 8 files stays one floor | Done (fixed name rules, no LLM) |
| `directory` vs `semantic` groups shown ("Grouped by folder / by type") | Done in the panel header |
| Restrained palette: graphite, warm interiors, accent only on the selected floor, no bloom | Done |
| Inspector: floor files (search, sort, paging, cards/rows), imports / imported by, totals | Done; paged rather than virtualised |
| Floor labels only at building level; world labels hide when they'd overlap | Done |
| Search opens a file directly | Done (existing search) |
| Modular GLB floors and interiors | Done: `asset/code-atlas/cutaway/cutaway_office.glb` (lobby, 7 interchangeable storeys, roof) stacked per folder; the generator is versioned beside it. Only the selected floor's outline is lit, in lavender |
| File studio (blueprint of one file) | Done: click a file (or search it) to open a blueprint with a station per kind of content (imports, types, constants, state, hooks, functions, effects, components, exports), a structure list, details, a code preview and "Open in Code". Read from the file's text by pattern, not parsed, and labelled so; falls back to the scan's facts when the text isn't available (sample city, unreadable file); `.env` files are never read. Flow and Explanation tabs, and symbol-to-symbol references, are not built |
| "Show references", "Trace flow", "Locate in tree" actions | Missing (Open source exists in the evidence panel) |
| Per-level camera, search and scroll persistence | Missing |
| Inspector as an overlay on small windows | Partial: the explorer folds away on windows under 1700px |
| Benchmark with 1,000+ files | Not run; needs the native app on a real project |
| Roads between districts | Removed on request; the spec asks to keep them |

Floors: F1 at the bottom; the lobby is the folder's own files ("All files").
Each tower's footprint, setbacks, window pattern, desks and rooftop come from the
folder's id. A journey still plays on the old blueprint layout.

- Click a floor or its label to select it, double-click goes inside, ↑/↓ move
  between floors. "Back to …" leaves in one step; Esc steps out one level.

## Behaviour (Phase 1: sample data)

- **World.** One floating platform holds the project. Each district is a GLB
  model chosen by its role: Services Forge, Controller Spire, API Terminal,
  Component Arcade or Database Vault. Districts sit in city blocks on a grid, by
  role, so the layout is the same on every visit. Streets run only in the
  corridors between blocks, and each district joins the nearest one with a
  driveway from its own edge; no street passes under a building.
- **Connections.** Edges between districts are grouped into one road per
  direction. By default they're faint, and only those touching the selection
  light up. "Show connections: All" lights every road. Inferred links are
  dashed.
- **District blueprints and folder layers.** A click on a district (in the
  world, the explorer or the minimap) opens its blueprint: a scene of its own,
  which the camera zooms into. Subfolders stand as big buildings (the district's
  model, smaller); files as small towers; both A to Z in on-screen reading
  order. Double-clicking a folder opens a layer deeper. Links and gates appear
  only for the selection (or with "Show connections: All").
  - Its files stand as towers on a blueprint slab. Tower height follows file
    length, and past 24 files the rest fold into a "+N more files" block.
  - Lines join files that use each other. Every district it talks to is a
    gate on the edge facing where that district lies in the world. Clicking a
    gate opens that district's blueprint.
  - In a blueprint, a click on a file selects it without moving the camera.
    A double-click or Enter flies to it. A click on empty ground selects the
    district again.
  - Esc steps back one level: journey, then the selection, then out to the
    world. The breadcrumbs and the explorer lead to the same places.
- **Night city.** The platform floats over a sparse lower city: blocks of lit
  facades with empty plazas between them, paved avenues with traffic,
  blinking rooftop beacons and rising motes of light. On the platform,
  streets with lamps and traffic join linked districts. Blueprints have
  footpaths between tower rows and from each gate, with people walking them.
  A low bloom makes trims and signs glow.
- **Streets are painted, not stacked.** Each scene's street network is drawn
  into one ground texture: kerbs, then asphalt over them, so streets meet in
  real junctions. Junctions with three or more approaches get zebra
  crossings. Centre dashes, on streets with traffic, stop at junctions.
- **Render budget.** Ambient motion redraws at 30 fps, not the display's rate.
  Input redraws at once. Nothing redraws while the window is hidden, or with
  reduced motion on. Shadows are computed when the scene changes, not every
  frame. The canvas renders at 1× pixel density; labels are DOM and stay
  sharp. Cars and walkers are positioned and drawn only inside the camera's
  view and short of where the fog hides the street; elsewhere they cost
  nothing until the view comes to them.
- **Panels.** The explorer and the evidence dock each fold into a slim rail
  from a control on their own edge, with `[` and `]`. The explorer's rail
  keeps a button per district and journey; the dock's rail shows the
  selection. The map's focus button, or `F`, folds both. The choice is
  remembered between visits.
- **Camera.**
  - The orthographic camera opens at the isometric angle.
  - Drag pans and right-drag turns, within limits.
  - Scroll, pinch or +/− zooms, between fixed bounds.
  - The camera can't pan off the platform or blueprint. ⌂ goes back to
    the whole world.
  - Flights ease in; with reduced motion they're instant.
- **Evidence dock.** What's in it depends on the selection:
  - **Project:** counts, the legend and the controls.
  - **District:** path, description, file and symbol counts, and links to
    other districts with their confidence.
  - **File:** path, summary, symbols with line ranges, and "Uses" / "Used
    by", each with `path:line` evidence and a badge.
  - **Journey:** numbered steps with evidence, previous/next, and End
    journey.
- **Journey ("Follow POST /quote").** It walks the hops in order. Each step
  flies to the file it starts in and enters that file's district. Numbered
  waypoints float over the files. Verified hops are solid lines, and the
  current one carries a moving signal. The inferred hop
  (`PricingRules.price → DiscountPolicy.apply`) is dashed and says why.
  The journey is labelled simulated.
- **Search.** Matches file and symbol names and paths, with name prefixes
  first. Arrow keys pick a result, and Enter flies there and selects its
  file.
- **Non-3D route.** The explorer lists every district and file as buttons.
  The List view shows the same world as plain lists. Without WebGL 2 the
  page opens in List view and says why.
- **Sample data.** The project is fictional. The stage, status bar and
  project panel say so. "Open source file" is disabled with a reason.

## Source

- `src/features/code-atlas/lib/`: `atlas-graph.ts` (graph records, index,
  district links, journeys, search), `atlas-layout.ts` (deterministic world
  layout), `atlas-navigation.ts` (a pure reducer for world, district and
  journey state, plus camera commands), `sample-project.ts` (the fixture).
- `src/features/code-atlas/components/world/`: the R3F scene. `three-elements.ts`
  wraps three.js classes with `extend()`, so the JSX is `<Three.Mesh>`.
  `SceneLabels.tsx` positions DOM labels from inside the canvas.
- `src/features/code-atlas/components/`: explorer, evidence dock, search,
  minimap, list view, status bar.
- `asset/code-atlas/`: the five GLBs, their generator `build_assets.py`, and
  metrics and licence notes.
- Tests: `tests/features/code-atlas/atlas-model.test.ts`.

## Dependencies

- `three`, `@react-three/fiber`, `@react-three/drei` (`@types/three` for
  types). All are loaded only with this page, which is a lazy route, and the
  world itself is a lazy chunk.
- Chain SDK: none yet. Phase 2 uses `desktop.folders` (`list`, `readText`,
  `stat`; `watch` later) through `src/platform/folders.ts`. No Chain request
  was needed (see the capability notes in the feature's `AGENTS.md`).

## Acceptance

- [x] Districts, towers, roads and the journey render from GLB assets and the
      graph. Nothing is positioned by file name.
- [x] Select, enter, back, search, journey stepping and the List toggle work in
      the running app, with no errors logged (checked with `chain inspect`).
- [x] Every verified edge in the fixture has evidence (unit test).
- [x] Inferred hops are never drawn or labelled as verified.
- [ ] An unfamiliar tester finds Services, inspects the sample route, reads its
      evidence and gets back, without instructions. (Phase 1 gate)
- [ ] Interactive within 2 s at 30 fps or more on a mid-range laptop. (Not yet
      measured.)
