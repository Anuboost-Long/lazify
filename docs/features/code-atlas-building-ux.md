> **Superseded (2026-11-01) as the default UI by `code-atlas-blueprint-pivot.md`.** Kept for history and for the legacy renderer while the pivot is verified.

# Lazify Code Atlas — City → Building → Floor → File UX Specification

**Document type:** Implementation-ready feature UX/behavior spec  
**Date:** 1 November 2026  
**Status:** Approved direction for agent implementation; final visual behavior requires testing in Lazify  
**Primary reference:** User's **actual Code Atlas main-city screenshot** (`image(20261101-005639).png`)  
**Visual reference for the next layer:** User-preferred **restrained, dark slate/purple cutaway office building**, with much less glow than the earlier neon concept  
**Scope:** Navigating from the existing project city into a district/folder, selecting floors, locating files, and inspecting symbols. **Do not redesign or replace the existing main city.**

> **Agent instruction:** Read the repository's root `AGENTS.md`, existing Code Atlas instructions, current working branch, Chain SDK contracts, and actual UI code before changing anything. This spec **supersedes earlier "District Campus / neighborhood → file tower" recommendations for the default drill-down**. It does **not** supersede security, graph evidence, rendering performance, or Chain SDK boundaries in those documents.

---

## 1. Product decision

The current project-level map already succeeds as a visual city. The issue is what happens **after** the developer enters a district containing dozens or hundreds of files. Repeating the city with identical towers and floating labels makes the code harder to read.

**Use one coherent world whose visual grammar changes with depth:**

```text
PROJECT (keep the existing city; district buildings)
  └─ DISTRICT / FOLDER (one focused, openable cutaway building)
       └─ FLOOR (real subfolder or clearly labeled logical file group)
            └─ ROOM / FILE (one selected file; searchable directory for all files)
                 └─ FILE STUDIO (imports, exports, hooks, functions, classes)
                      └─ SYMBOL / SOURCE (actual code and verified relationships)
```

**Mental model:** The city tells you *where* code lives. The building tells you *how the selected area is organized*. The floor tells you *which files belong together*. The room and evidence panel tell you *what the code does*.

The floor is **not** a literal OS directory unless it is backed by one. If grouping by type or feature, explicitly mark it **Logical group** and preserve real file paths.

### What this does not mean

- Do not replace the root city with a giant skyscraper. Root stays the current city layout.
- Do not create one floor per file or one tall tower per file.
- Do not force every folder to have seven floors. Group based on actual contents.
- Do not convert all directory depths into endless skyscrapers; deep navigation may switch to a focused wing, floor directory, or source-first list.
- Do not require a user to navigate 3D to open a known file. Search and a complete file list remain available at every depth.

---

## 2. Preserve the exact current main-layer identity

Reference main-city screenshot: isometric grid, raised square plots, connecting roads, dark navy skyline, minimal cards with labels/counts, purple/pink buildings, and restrained cyan accents. Examples shown in the reference include `Ui`, `Api Studio`, `Platform`, `Workspace`, `Lib`, `Agents`, `Tests / Shared`, `Other`, `Code Atlas`, `Docs`, and more. These names/counts are **visual examples**, never hardcoded project data.

**Keep:**

- Existing Lazify application shell, left navigation, project selection, and Chain-based integration.
- The current root-city layout and its existing 3D art/asset family.
- Each district as a selectable map entity, with authentic file counts.
- Existing camera/panning interaction unless a measured usability defect requires change.
- Visual colors and identity of districts; downstream screens should be a *calmer variant* of that same design.

**Targeted improvements only:** label collision avoidance, selection clarity, accessible entry into district, and optional concise inspector. Do not take this task as permission to rebuild the city.

### District interactions

| Action | Behavior |
|---|---|
| Hover / keyboard focus | Outline/highlight district and display compact summary, no camera travel |
| Single-click | Select district and expose `Explore`, `Files`, `Search here` actions; preserve map orientation |
| Double-click, Enter, or `Explore` | Animate into the **district building** (user-triggered navigation) |
| Back / breadcrumb | Return to the **same city camera position and selected plot** |
| Search result | Allow direct navigation to a file/symbol, without traversing every intermediate scene |

---

## 3. District entry: **Cutaway Building** (the new default)

### Appearance

The chosen district transforms into **one visually prominent, detailed 3D building**. The surrounding city remains a muted backdrop; the building's exterior opens to reveal floors. Avoid cloning twelve identical towers around it.

The building should resemble the *recent approved less-colorful concept*:

- Slate/graphite architecture, subtle purple selection outline, warm neutral interior lighting.
- Distinct floors with rooms, desks/screens, walls, corridors, rails and architectural depth.
- Only the **selected floor** gets a brighter accent; the remaining floors are neutral.
- Low-saturation city background and minimal decorative bloom; no magenta floodlighting.
- Real GLB geometry, not a pasted image or CSS hotspots. Reuse the existing Lazify asset kit, extending it with **modular building floors and interiors**.
- Text is in a crisp 2D UI layer, not baked into textures or distorted on geometry.

### Screen layout (desktop)

```text
┌──────────────── Lazify's existing application shell ────────────────┐
│ Project > [District] > [Building] > [Floor]  [Search]    [Back]     │
│                                                                    │
│  3D BUILDING / CUTAWAY (main focus)             CONTEXT INSPECTOR   │
│  ┌───────────────────────────────────────┐     ┌─────────────────┐ │
│  │       roof / district identity        │     │ Selected floor  │ │
│  │ [F5] Tests        ─────────────────── │     │ File search     │ │
│  │ [F4] Hooks        ─────────────────── │     │ Sort / filters  │ │
│  │ [F3] Modals       ─────────────────── │     │ Files list/grid │ │
│  │ [F2] Panels   ◀── Selected, open      │     │ Open code       │ │
│  │ [F1] Monitoring   ─────────────────── │     │ Dependencies    │ │
│  └───────────────────────────────────────┘     └─────────────────┘ │
│                Mini navigation / reset camera controls             │
└────────────────────────────────────────────────────────────────────┘
```

Target balance: the building dominates the available scene; inspector uses a smaller resizable/collapsible side area. Do not insert a second full project explorer if the existing Lazify sidebar already supplies it.

### Interactions

1. Entering: camera moves toward the selected district and **cross-fades into the cutaway building scene**; don't literally rebuild the entire city during flight.
2. The default is an **overview of the whole building** (all floors readable at a glance). **No arbitrary auto-selection** that hides the whole structure.
3. Hover one floor: subtly light its outline and show `Floor name · N files`.
4. Click a floor: select it, illuminate that floor, optionally retract its outer wall, and populate the right inspector with the full file catalog.
5. Double-click or `Enter floor`: move the camera closer to the floor interior; provide a visible Back/Exit control.
6. Click a file: show a concise preview and source actions. Double-click or `Open file` goes to File Studio/source.
7. Back: **Floor → Building → City**, preserving prior floor selection, scroll position and camera state.

**Motion rules:** avoid automatic camera flights on hover or single click; make every transition interruptible; restore focus and preserve context; reduced-motion mode uses instant cross-fades. Animation durations are tunable design tokens, not hardcoded to source parsing.

---

## 4. Floor model: scalable and truthful

### Default algorithm (smallest sufficient model)

Group in this priority order:

1. **Actual immediate subfolders**, where that hierarchy is meaningful.
2. **File roles** for direct child files or flat directories: components, hooks, services, routes, tests, models/data, types, config, utilities, and others (only when present).
3. **Feature/name grouping** only with deterministically explainable rules when folder/type groups remain excessively large.
4. **`Other`** as a transparent fallback with an accurate count and complete list. `Other` must never hide files permanently.

Do not silently label inferred groups as physical directories. Keep `groupKind: 'directory' | 'semantic'` and show this fact in the inspector, breadcrumbs and full-list navigation. Grouping rules should be inspectable and stable; **do not use an LLM to invent the floor structure**.

### Floor count / capacity

These are UI budgets, **not file limits**:

| Contents of the selected area | Visual behavior |
|---|---|
| 0 files | Clear empty floor / no-results state, plus underlying directory navigation |
| 1–8 files | Open a compact **single-floor studio** directly; don't create fake floors |
| 9–40 files | 2–5 meaningful floors where useful; direct source-first list also available |
| 41–200 files | Roughly 4–8 grouped floors/wings; show counts; file catalog handles all files |
| 201–1,000 files | Keep a bounded number of visible floors (target 5–8); large floor may have wings or filters |
| 1,000+ files | **Do not increase building height indefinitely.** Use bounded floor grouping, searchable/virtualized catalog, optional secondary wings / levels of grouping |

If there are more than ~8 meaningful groups, consolidate into a small set of **wings** or provide a labeled floor-directory selector. Do not collapse real folders into misleading names purely to fill an 8-story shape.

A floor may contain 200 files even though the 3D floor shows only a few illustrative desks/rooms: the **2D catalog is the authoritative complete list**.

### Example from the actual root map

Selecting `Lib (331 files)`:

```text
Root city
  > Lib (331 files)            [real count from the index]
    > Cutaway building
       F5  Types & contracts     [count from real data]
       F4  Shared utilities      [count from real data]
       F3  Data access           [count from real data]
       F2  Helpers               [count from real data]
       F1  Other / direct files  [count from real data]
       [Browse all 331 files]   [search within Lib]
```

**Important:** The illustrative floor names above are *not* a requirement to force these groups onto `Lib`. Use real folder/file metadata. Show why a file was assigned to a group.

### When the user selects a floor

The inspector should show: title and count; path/scope; source directory vs logical-group indicator; search within scope; sort by name/type/recent activity; a virtualized list or compact grid of files; file type; optional meaningful dependency/activity indicators; actions `Open source`, `Show references`, `Trace flow`, `Locate in tree`.

**Never render 42 floating file labels or 42 skyscrapers** simply because a floor contains 42 files. Display a small handful of meaningful 3D props at most, and make every file available in the inspector. No fabricated file names or statistics.

---

## 5. File as a room / focused studio

Select `AgentMonitorPanel.tsx` from the `Panels` floor:

- Building stays in context (breadcrumb and optional small minimap), but the camera focuses on **one file room/studio**.
- Show the file's authentic path, language, imports, exports, classes, functions, React hooks, and references, where extraction is supported.
- Use the original nested asset language: meaningful stations/props (import dock, hook console, function workstation, export terminal). **No city of new towers.**
- Limit the *visible* stations to ~5–7 meaningful zones; put full symbol lists in a searchable side panel.
- `Open source` jumps to the exact file and, for a selected symbol, to its evidence-backed line.
- Mark unsupported or inferred relationships as such. **Never present AI guesses as verified calls.**

### Avoid unnecessary steps

If a file has only one function and a few lines, open the code/evidence view directly rather than forcing an elaborate studio. If a developer searches `AgentMonitorPanel.tsx`, jump directly to that file with context and breadcrumbs.

---

## 6. Search, trace, and recovery paths

**Search is always available** in city, building, floor, and file views. Searchable entities: folders, file names, symbols, and supported references. Users should be able to search across the whole project or filter to the selected district/floor.

**Journey / Trace mode:** show a guided, source-backed path between relevant files and symbols. It may illuminate floors/buildings across the city, but must not generate arbitrary roads or connections. A complete 2D sequence of trace steps and source evidence is always available.

**State persistence:** store selected project, selected district, floor ID, file ID, camera position per level, search query/filter/scroll, and open inspector tab (prefer session persistence initially). Navigating Back must not reset the user's place or silently reorder the world.

**Fallbacks:** if scanning fails, an asset is missing, a module lacks a recognized role, the machine has limited GPU, or accessibility mode is requested, use the complete 2D hierarchical browser. Do not make source access depend on graphics support.

---

## 7. UI readability rules (non-negotiable)

1. **Default labels:** district level only labels visible plots that fit without overlap; building level labels only floors; floor level 2D file list names are readable in full.
2. **Collision handling:** screen-space label layout, priority culling, and truncation with full text on hover/focus. No overlapping tag clouds.
3. **Colors:** dark navy/charcoal/slate foundation, restrained lavender/purple selection, sparse cyan for relationships, warm white interiors. Preserve Lazify's existing green primary actions where appropriate. No excessive neon, glow, bloom or saturation.
4. **Shape language:** different major folder roles may use different exterior details, but do not demand unique GLBs for every code file. Floors and rooms use modular shared assets.
5. **Hierarchy:** one obvious selected item at a time; others become quiet, never equally bright.
6. **Readability:** text belongs to accessible, high-contrast UI components; not tiny glowy 3D labels. Full filename visible in inspector or tooltip.
7. **Responsive behavior:** on smaller windows, inspector becomes an overlay/sheet while the 3D viewport keeps usable space.
8. **Keyboard/accessibility:** Tab/arrow focus, Enter to select/open, Escape to step back/close; meaningful screen reader names; reduced motion; full list alternative.
9. **Explainability:** show `Grouped by folder` / `Grouped by type`, counts and real paths. Never disguise invented semantic grouping as source hierarchy.
10. **Visual usefulness:** each animation or building element should help orientation, selection or dependency understanding; remove decorative features that hinder navigation or performance.

---

## 8. Data and rendering responsibilities

The **source graph** is authoritative, not the 3D scene. File identities, symbols, parent folders, imports/calls, and source locations come from project analysis. The renderer consumes a deterministic **view model** derived from that graph.

Minimal conceptual types (illustrative, adapt to existing code):

```ts
type GroupKind = 'directory' | 'semantic';

type AtlasFloor = {
  id: string;           // stable within graph revision; not its displayed floor index
  buildingId: string;
  name: string;
  groupKind: GroupKind;
  scopePath: string;
  fileIds: string[];    // complete, no skipped or invented files
  order: number;
};

type AtlasBuildingView = {
  districtId: string;
  displayName: string;
  totalFileCount: number;
  floors: AtlasFloor[];
  selectedFloorId?: string;
};
```

**Integrity requirements:** every file in scope is reachable exactly once in the current primary grouping (unless filtered by an explicitly selected view); total floor counts must reconcile with the district's total file count under the same scope; changing sort or filters must not mutate graph identity.

**Performance requirements:** lazy-load interiors, reuse GLB geometry/materials, use instancing for props, avoid generating all file meshes, dispose GPU resources on exit, throttle updates, and benchmark a representative large project with 1,000+ files. Virtualize long file lists. Avoid large full-graph layout calculations on every click.

---

## 9. Chain SDK boundaries and capability requests

Lazify's application layer owns: graph indexing/analysis, grouping and floor assignment, visual scenes, selection and inspector state, navigation, and MCP tool definitions. **Chain SDK** remains the integration layer for supported native/project operations.

- Audit current Chain SDK contracts in the actual working branch **before assuming a capability exists**.
- If recursive read-only workspace access, safe directory watching, file changes or other native operation is genuinely missing, submit a **minimal capability request** through the established Mneme/Lazify-Chain contract-first workflow.
- Do not add direct native OS/Tauri/Electron bypasses into Lazify. Do not invent Chain API signatures in production code.
- Project reading must be explicitly scoped to user-authorized workspace roots, ignore secrets and generated/vendor paths by default, and avoid executing untrusted project code during indexing.
- No SDK expansion for purely visual behavior (camera animation, grouping, 3D prop placement, labels): that belongs in Lazify.

---

## 10. Implement in vertical slices, not a rewrite

**Phase A — Preserve root and create entry transition**

- Reuse current root city untouched except selection/entry UX fixes.
- Add deterministic `City → Building → City` state and saved camera context.
- Use one real project district as the test case.

**Phase B — Build a polished, reusable cutaway model**

- Create modular GLB floors, cutaway/closed exterior variants, selective lights, hover/selection feedback, and low-cost details.
- Build in the restrained art direction; test a single building before scaling assets.
- Ensure floor geometry maps to stable `floorId` values.

**Phase C — Real grouping + inspector**

- Generate floors from real project graph data.
- Click floor → show every actual file via complete searchable/virtualized catalog.
- Support meaningful small/large/flat-folder cases.

**Phase D — File Studio + source evidence**

- Enter a file, show relevant symbol zones; open actual code/source lines.
- Keep search/direct navigation and a source-first view.

**Phase E — Trace, scaling, polish**

- Source-backed guided journeys, watch/incremental updates, accessibility/performance passes, and usability tests.
- Integrate MCP via existing Chain pathways after contracts are verified.

### Before a coding agent edits anything

Read existing root `AGENTS.md` and feature instructions; locate the **real current implementation and asset registry**; identify existing navigation/selection state; list which Chain contracts are available vs requested. Submit a short implementation plan with changed files. Work only on the next incomplete phase. Do not reimplement everything in parallel.

---

## 11. Acceptance tests (must pass on real data)

- [ ] The main city still looks and navigates like the supplied reference screenshot; no unrequested redesign.
- [ ] Selecting `Lib` (or another real large district) provides a visible way to enter the cutaway building.
- [ ] Entering and exiting preserves the correct district, camera, selection, search and breadcrumb state.
- [ ] A building shows a bounded number of authentic floors, not one floor per file or hundreds of towers.
- [ ] Floors distinguish real directories from semantic groups and counts reconcile to the actual indexed scope.
- [ ] A 331-file district remains legible; every indexed file is available via search/full list.
- [ ] A 1,000+-file district stays usable and does not balloon 3D object counts with file count.
- [ ] Selecting a floor highlights only that floor and opens its complete file directory with no overlapping floating filename labels.
- [ ] Direct search can open a file without the user navigating City → Building → Floor manually.
- [ ] A selected source symbol opens the real file and line, or clearly reports unsupported analysis.
- [ ] Full keyboard/reduced-motion/source-first alternative works without needing to understand 3D.
- [ ] Existing Chain SDK boundaries remain intact; no ad-hoc native shortcuts or invented SDK APIs.
- [ ] Visual QA compares the new cutaway building to the **restrained slate/purple concept**; root stays the existing richer city style.
- [ ] At least one developer unfamiliar with the project can locate a specified file and explain its containing group without assistance.

### Example walkthrough (definition of done)

> From the existing city, choose `Lib` → enter the openable cutaway building → inspect the available floors → choose a meaningful group → search for a known file → open its actual source → follow one verified reference → use Back to return to the exact previously selected floor and then to the same city view.

A pretty animation without this end-to-end ability is **not complete**.

---

## 12. Relationship to earlier documents

- **Root screenshot is authoritative** for the project's city-map appearance.
- **This document is authoritative for the default nested UX**: `City → Cutaway Building → Floor → File Studio → Source`.
- `CODE_ATLAS_UX_REDESIGN.md` and `CODE_ATLAS_SCALING_BEHAVIOR.md` remain useful for label collisions, accessibility, source evidence, search, and performance, but their default **Campus / Neighborhood** navigation is superseded here.
- Existing real GLB asset kits remain the art foundation. New modular floor/interior models should evolve from the **same design language**, with less saturation in deep views.
- All earlier mockup counts and file names are examples, not proof of a specific repository state.

**North star:** A developer should feel like they're entering a real, understandable software building — not getting lost in a second city or staring at a stack of UML cards.
