# Code Atlas — Lenses (V2 Step 3 plan)

Status: 3a built (2026-11-01); 3b (the 3D Screens scene) built (2026-11-02). Spec: `code-atlas-full-stack-blueprint.md` §3–§6, §9. Roadmap: `code-atlas-v2-roadmap.md` Step 3. Data comes from Steps 1–2 (`graph.projects`, `graph.records`).

## Goal

Open a project and start from what it exposes, not from its folders: the screens users can reach, the API calls and entry points, and how one leads to the other. Every item opens its source file and line.

## Scope split

- **3a (build first):** lens model, lens switch, Screens / APIs / Journeys views as list and detail, coverage panel, per-project lens memory. No GPU needed, so it satisfies the "non-3D list mode" rule from day one.
- **3b (after 3a is checked on real projects):** a 3D Screens scene that reuses the blueprint pads and the dark shell. It renders the same lens model; it adds no data of its own.
- The current folder views stay as the **Files** lens, unchanged. That is the fallback for unclassified projects and the whole sample project.

## What each lens shows

| Lens | Lists | Selecting an item shows |
| --- | --- | --- |
| **Screens** | `screen` nodes, grouped by first route segment (or by project in a monorepo) | **Screen foundation:** components it renders (tree, depth-limited), actions (handlers it triggers), API calls it reaches (with the chain that leads there), files involved. Every row has `path:line`. |
| **APIs & entry points** | `http_endpoint` nodes (Next route handlers today) and the app's outgoing `api_client_call` nodes grouped by host and path prefix. Backend adapters (Steps 4–5) add real routes here. | For a call: method, host (env name shown as such), path, call site, who triggers it. For an endpoint: method, path, handler, source. "Callers: unknown" until Step 6. |
| **Journeys** | Screens that reach at least one request | The ordered trace: screen → action → function → API call, each step with evidence and a verified / inferred badge. It ends at "Unresolved endpoint" with the reason until Step 6 links calls to routes. |

Rules carried over: absence of an edge means "not discovered"; nothing is drawn as verified without evidence; env values are never shown, only names.

## Which lens opens first

From `graph.projects` (Step 1), per spec §3.1, and remembered per project afterwards:

- Frontend project, or mixed → Screens.
- Backend only → APIs & entry points.
- Neither, or `unclassified` → Files, with an "Unclassified" notice saying what evidence is missing.
- Sample project (no records) → Files, as today.

A lens whose data is empty is disabled with the reason in its tooltip, not hidden.

## Layout

```text
PageActions:  [project ▾]  [search]  Screens | APIs & entry points | Journeys | Files   [3D | List]*
┌ Coverage strip: 3 apps · Next.js, Expo, Django · analyzed 2 of 3 · 147 calls not followed ┐
├──────────────────────┬────────────────────────────────────────────────────────────────────┤
│ Catalog (grouped,    │ Foundation / trace for the selected item                           │
│ searchable, keyboard)│ sections with path:line, [Open source] on every row                │
└──────────────────────┴────────────────────────────────────────────────────────────────────┘
* The 3D | List toggle (3b) shows on the Screens lens only.
```

In a monorepo a scope selector filters by detected project. The coverage strip expands to the full per-project table (language, framework, analysis level, unfollowed calls, warnings).

## Code

New, all under `src/features/code-atlas/`:

- `lib/records-index.ts`: pure. Indexes `graph.records` once (out-edges by source, nodes by id) so a 200-screen project stays instant.
- `lib/lens-model.ts`: pure. `availableLenses`, `defaultLens`, `screenCatalog`, `screenFoundation(screenId)`, `traceOf(screenId)`, `apiCatalog`. Unit-tested against real analyzer output from inline fixtures.
- `hooks/use-atlas-lens.ts`: lens, scope and selection reducer; remembers the lens per project root in `localStorage`.
- `components/lens/`: `LensSwitch`, `CoveragePanel`, `Catalog`, `ScreenFoundation`, `ApiDetail`, `TraceView`, `SourceRow` (path:line, confidence badge, open source).
- `pages/CodeAtlasPage.tsx`: choose between the existing `AtlasWorkspace` (Files) and a new `LensWorkspace`. The lens workspace is a sibling component so hook order stays stable; nothing is added to the 574-line workspace.

Existing code touched, minimally: `CodeAtlasPage` (the switch), `atlas-session` (the agent session must be set from the page, not only from `AtlasWorkspace`, or agents would see a stale map while a lens is open), i18n files.

Not touched: scanner, analyzer, blueprint scenes, MCP tools (their lens output is Step 7).

## Strings (en, cn, kh)

Lens names (Screens, APIs & entry points, Journeys, Files); section titles (Components, Actions, API calls, Files involved); states (Unclassified project and what is missing, lens has no data, "Callers: unknown", "Unresolved endpoint" and its reasons, "Not followed"); coverage labels; verified / inferred badges reuse the existing keys.

## Tests

- Pure model: default lens per project shape; catalog grouping; foundation of a screen from a fixture (renders, triggers, requests); a trace that stops at an unresolved endpoint; a screen with no request.
- Component: lens switch with keyboard; catalog selection; every row's open-source call carries the right path and line; page smoke with a graph that has records.
- Real check on `Admin_Portal`, `Infinity_MobileApp`, lazify-chain and `website/` in the running app: open each, confirm the first lens, select a screen, open its source.

## Risks

- **Honest APIs lens before backend adapters.** Until Steps 4–6 it shows the app's outgoing calls and Next route handlers, labelled as such, and must not look like a backend catalog.
- **Hooks/state** (spec §4) are not analyzed yet. The foundation omits that section rather than showing an empty one; it joins when an analyzer provides it.
- **Large catalogs:** collapsible groups plus search first; virtualization only if a real project needs it.
- **Visual consistency:** use existing tokens (`bg-soft`, `border-border`, `text-muted`), `SegmentedTabs`, and the existing evidence-row patterns; no new surface styles.

## Gate

On `Admin_Portal`, Code Atlas opens in Screens; selecting `/inf/booking/motor` lists its components and the API calls it reaches. Its page awaits five actions in its body, so those five requests appear under API calls, each shown `via` its action function; the Actions section lists only event handlers the screen triggers. The Journeys lens shows the same requests step by step; list mode works with WebGL off; switching to Files shows the unchanged folder views, with the coverage panel above them.

## What 3a shipped (2026-11-01)

- `lib/records-index.ts` and `lib/lens-model.ts` (pure): lens availability and default, screen catalog, screen foundation, traces, API catalog and detail. `hooks/use-atlas-lens.ts` remembers the lens per project (`localStorage`, key `lazify-code-atlas-lens:<root>`).
- `components/lens/`: `LensSwitch`, `CoveragePanel`, `ScreenCatalog` (and `JourneyList`), `ApiCatalog`, `ScreenFoundation`, `TraceView`, `ApiDetail`, `LensWorkspace`, plus small shared pieces. `SegmentedTabs` gained an optional `disabled` tab, which keeps its hover hint.
- `CodeAtlasPage`: a small `ReadyAtlas` picks the lens. Files renders the existing `AtlasWorkspace` untouched; the switch only appears when the project has analysis records, so the sample project looks as before. The agent session is now set from `ReadyAtlas`, so agents see the same map whichever lens is open.
- 56 strings in en, cn and kh.
- Tests: model (10), components (5), shared fixture. Checked visually by mounting the lens workspace on the running dev server with a graph from the real worker; not yet checked with a scan of a real project in the native app.

Differences from the plan: a screen's components show their definition `path:line` (not where they are rendered); the Files list in the foundation links to line 1; the APIs lens has no separate scope for endpoints versus calls beyond the app selector.

### Checked on real analyzer output (2026-11-01)

| Project | Default lens | Screens | Groups | Largest reach set | `createLensModel` + lenses + screens + APIs |
| --- | --- | --- | --- | --- | --- |
| `Admin_Portal` | Screens | 190 | 4 | 114 | 6 ms |
| `Infinity_MobileApp` | Screens | 59 | 1 | 87 | 1 ms |
| lazify-chain | Screens | 27 | 7 | 162 | 1 ms |
| `rent-trace` | Screens | 3 | 2 | 6 | under 1 ms |

`/inf/booking/motor` has its three rendered components and its five awaited requests under API calls. A screen's reach set is capped at 20,000 nodes; the largest seen is 162, so no list was cut. A flat app's top-level screens with nothing under them share the root group instead of one group each.

Also in 3a: the coverage panel shows above the Files lens too (open by default when no project was analyzed), so a C# or Python project that has only been recognised still says what it is. Leaving Files unmounts the folder workspace, so its navigation and camera reset when you come back to it.

Left as they were: the Sonar findings in `AtlasWorkspace` (complexity, nested ternaries) predate this work.

## 3b shipped (2026-11-02): the 3D Screens board

The Screens lens opens as a blueprint board where the device can draw WebGL, with a 3D | List toggle (remembered in `lazify-code-atlas-view`). It adds no data: every pad is a row the lens model already lists.

- **Three levels, one board:** route groups (`dock` pads, biggest first) → one group's screens (`component` pads, most API calls first) → one screen at the centre with the API calls it reaches as `gateway` pads joined by links. Links are teal when verified and amber when inferred.
- **Paged:** at most 9 pads per page (`MAX_PADS`); a pager (‹ 10–18 of 23 ›) turns through the rest in the same biggest-first order, so nothing is left to the list alone. With a screen open, ‹ › step to the previous and next screen of its group (wrapping), so a set can be read without going back.
- **Moving:** drag to pan, wheel to zoom; labels let pointer events through to the board (they stay keyboard-focusable). Click a group to open it, a screen to see its reach, a call chip or pad to open its source line, "Back to …" to go up. The detail panel opens beside the board when a screen is picked and the catalog steps aside to give the board room.
- **Reused:** `Board`, `Pad`, `Artifact`, `Backdrop`, `CameraRig`, `LabelProjector` from the blueprint world. `CameraRig` gained an optional `fitOnResize` so the board re-frames when the panel opens.
- **Code:** `lib/screens-scene.ts` (pure stages, unit-tested), `components/lens/ScreensScene.tsx` (the canvas, lazy-loaded), `ScreensBoard.tsx` (level state), `ViewToggle.tsx`, `hooks/use-lens-view.ts`.
- **Not done:** the APIs and Journeys lenses stay lists; no layout is saved; pads of one kind look alike (the artifact kit is still primitives). Checked in the browser against a 14-group synthetic app, not yet against a real scan in the native window.

## UI backlog (after the features in the roadmap are done)

Asked for by the owner on 2026-11-02, not started:

- ~~Colour-code the 3D board.~~ Done 2026-11-02, see below.
- Long route names are cut off on the board labels; show the last segments.
- The Files lens world (the 3D city and folder boards) is still a fixed dark stage and does not follow the light theme; only the Screens board does.
- Sort options for a group's screens.

## Colour by kind (2026-11-02)

Every pad, artifact top piece, link and label takes the colour of what it stands for, from one table (`components/world/blueprint/tones.ts`): route group / folder blue, screen / component violet, API call / gateway amber, service pink, data teal, types cyan, constants yellow, state lime, hooks orange, effects red, functions indigo, tests green, imports and plain files slate. The five district hues are the asset kit's. Idle artifacts stay graphite with a flat coloured top piece and don't glow; the lit one glows in its own colour. Inferred API links are dashed, verified ones solid. The Screens board has a colour key for the kinds on show. Colour is never the only cue: each kind keeps its silhouette and label. The same table colours the folder and file blueprints in the Files lens.

## Board surface and theme (2026-11-02)

The board is printed like a drafting sheet instead of a plain plate (`blueprint/board-pattern.ts`, drawn once per theme into a canvas texture): a hatched margin, a dot matrix, dashed orbit rings through the ring the pads stand on with compass ticks every 15°, and registration marks at the corners, under the section grid. The Screens board follows the app's light and dark theme live (`hooks/use-app-theme.ts` watches `data-theme`): sky, fog, plate, pattern ink, pad plates and lighting change, the stars go in light mode, and every label, button and the colour key use the app's theme tokens instead of fixed slate. The scanning and failed notices do too. Blueprint boards elsewhere (folder and file views) get the pattern but keep the dark theme.
