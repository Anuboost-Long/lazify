# Lazify Code Atlas — Blueprint-First UX Pivot

**Document type:** Product decision + implementation handoff for coding agents  
**Date:** 1 November 2026  
**Status:** Proposed pivot for implementation / visual review  
**Scope:** Replace **all default city/building/floor navigation**, including the **project root/base folder**, with a consistent, explorable **isometric software blueprint**. Keep Lazify's application shell and Chain SDK architecture.

> **Agent directive:** This document is the **current authority for Code Atlas presentation and navigation**. Read the repository's root `AGENTS.md` and the current feature instructions first. Where older documents require **Project City**, **District Campus**, **Cutaway Building**, **Building Floors**, or **File Rooms** as the default UI, **this pivot supersedes those presentation decisions**. Do not override their valid security, graph, source-evidence, Chain SDK, or performance requirements. Do not begin by rewriting unrelated Lazify screens.

## 1. Why we're pivoting

Previous visual prototypes made the project memorable, but their metaphors stopped helping as we drilled down:

- The city/map got crowded as folders and files multiplied.
- Repeated towers/GLBs made unrelated files look identical; users had to read floating labels to understand anything.
- The cutaway-building/floor idea imposed arbitrary physical hierarchy on code structure.
- A file represented as a building did not directly explain imports, inputs, logic, calls, outputs, or source evidence.
- Developers need a quicker answer to **what is this, how does it work, what does it touch, and where is the source?**

**Decision:** Treat the whole repository as a navigable **technical system**, not a literal city. Use one coherent blueprint visual language from the **root folder** through nested folders and individual files. Depth changes the **information shown**, not the entire art style.

### Desired experience

> **Open a project → recognize its major systems → select one → understand the selected module → inspect one file's complete structure → follow grounded connections → jump to actual code.**

The exploration should feel polished and game-like **through motion, selection, layered isometric modules and meaningful interactions**, not through skyscrapers or decorative roads.

## 2. Final navigation model (replaces city → building → floor)

```text
Lazify Code Atlas
  └── PROJECT ROOT BLUEPRINT             overview of modules / root folders
       └── FOLDER / MODULE BLUEPRINT     subfolders + files grouped by role
            └── FILE BLUEPRINT          internal code sections + relationships
                 └── SYMBOL INSPECTOR    one function/class/hook/etc. + evidence
                      └── SOURCE          open exact file and line in editor

At every level: Search • Breadcrumbs • Complete item list • Inspector • Back
Across levels: Trace / Dependencies / Changes are task-specific overlays
```

| Level | Primary question | Center visualization | Left panel | Right panel |
|---|---|---|---|---|
| **Project root** | What systems make up this repository? | Isometric **module schematic**: role-specific pads around a project core or arranged by bounded sections | Root directories / packages / modules | Selected module overview, files and dependencies |
| **Folder/module** | What's inside and how is it organized? | Focused **subsystem schematic**: real subfolders + semantic file collections | Complete folder tree and file list | Selected item, purpose, source paths, related items |
| **File** | What does this source file actually do? | **File blueprint**: labelled, recognizable code-category artifacts and filtered relationships | File outline: imports, types, state, hooks, functions, effects, exports etc. *when present* | Explain selected symbol, references, source snippets |
| **Symbol** | How does this specific function or class work? | One focused symbolic artifact, local incoming/outgoing steps | Nearby symbols / callers / references | Signature, behavior, exact lines, confidence, link to source |

**Important:** The blueprint is NOT a generic UML canvas, unconstrained node graph, or a static AI picture. It is an **interactive, structured 2.5D/3D interface driven by a canonical project graph**.

## 3. Visual identity — preserve Lazify, not the city

**Visual reference:** The user-approved *File Blueprint* concept: dark desktop shell, restrained purple accents, clean labels, tactile isometric mini-models representing imports/state/functions/etc., and a contextual inspector. This is the **target direction**, not a literal screenshot to reproduce pixel by pixel.

### Palette and hierarchy

- **Background:** deep navy / charcoal (`#0B1020` approximate); low-contrast drafting grid.
- **Surfaces:** slate/blue-gray (`#151D2D` and `#202A3A` approximate); subtle depth and thin borders.
- **Primary Lazify action:** preserve the application's established **green** token. Do not recolor the whole app purple.
- **Selection / blueprint identity:** **muted violet**. Selected artifact can brighten; all idle artifacts must not glow.
- **Secondary evidence:** restrained cyan for verified highlighted relationships. Amber only for warnings/unresolved items. Avoid pink/purple/cyan saturation everywhere.
- **Text:** clear type hierarchy, readable filenames and icons; information must never be encoded by color alone.
- **Motion:** subtle lift, path reveal and camera easing; avoid constant animated particles or flying labels.

### Layout targets (desktop)

- Existing Lazify navigation shell remains unchanged.
- **Left:** contextual explorer, search/filter and exact item list; resizable/collapsible.
- **Center (~60–70% of available feature width when possible):** interactive blueprint surface, focused on understanding.
- **Right:** contextual inspector that opens on selection; resizable/collapsible, never permanently required just to navigate.
- Header: `Project > Folder > File`, scope badge, source freshness, quick switchers for `Overview / Structure / Flow / Dependencies / Changes` (show only supported modes).
- Do not hardcode desktop widths. Small windows must retain a full-width navigable list and accessible inspector drawer.

The center is not a field of identical cards. It contains **a handful of art-directed, recognizable isometric artifacts**, with selection emphasis and well-spaced labels. The left panel guarantees full enumerability of the project.

## 4. Asset language: meaningful physical models, not identical buildings

Develop a compact reusable **Blueprint Artifact Kit** (optimized GLB or other renderer-native assets, depending on verified Lazify frontend). Assets express a *role*, not an invented runtime behavior.

| Semantic meaning | Visual artifact / icon | Label examples | Notes |
|---|---|---|---|
| Project / package | Central core terminal, package cube | `Portal_MobileApp_API`, `src` | One focal anchor, not a tall city tower |
| Real directory / module | Modular dock / stacked folder platform | `Controllers`, `Services` | Always mark a physical directory as a folder |
| UI component | Component tile / layered screen panel | `AgentMonitorPanel.tsx` | Distinct from generic file |
| API endpoint / route | Gateway / port terminal | `POST /quote` | Only show confirmed route metadata |
| Service / business logic | Gear / processing engine | `PremiumCalculator` | Role verified by parser or user classification |
| Data model / schema | Vault / data cylinder | `MotorQuote`, `schema.prisma` | Do not imply a database connection if none is known |
| Imports / dependencies | Interlocking cubes / intake connector | `8 imports` | Linkable to precise import declarations |
| Types / interfaces | Layered specification sheets | `QuoteRequest` | Separate from runtime objects |
| Constants / config | Settings console / parameter chip | `MAX_RETRIES` | Show actual values only when safe |
| State / input | Stacked data canister | `selectedAgentId` | Only for appropriate files/frameworks |
| Hooks / lifecycle | Hook / loop terminal | `useAgentMonitor()` | Show only if language/framework supports notion |
| Function / method | Processing gear / function pedestal | `handleRefresh()` | Source-backed function symbol |
| Effects / I/O | Pulse / event actuator | `useEffect`, `fetch` | Do not assert all effects run in a single sequence |
| Render / output | Preview display / output screen | `JSX`, `return` | Language-specific output representation |
| Tests | Lab / validation instrument | `quote.test.ts` | Test references only when indexed |
| Unknown / unsupported | Neutral document slab | `helper.xyz` | Never fabricate a semantic role |

**Rules for models:**

1. Silhouette + icon + name + actual role must identify the item **before** relying on color.
2. **One artifact per visible semantic group**, not necessarily one per file/symbol. A file list can contain thousands while the scene shows a few meaningful group artifacts.
3. Reuse and instance an asset; deterministic shape variants are fine. Do not procedurally create unbounded unique GLBs per file.
4. Display name and count anchored to each artifact; avoid billboard labels crossing the canvas. The selected item may show extra information; nonselected labels stay short.
5. **No invented relationships, props, counts or process steps** to make the scene attractive.
6. Reuse underlying materials/geometry from the previous asset work if helpful, but the **city kit, skyscraper kit and cutaway office floors are legacy optional assets**, not default blueprint building blocks.
7. Keep model selection separate from graph facts; asset changes must never change symbol IDs or source locations.

## 5. Project root/base-folder blueprint (this is the new first screen)

On project selection, render the **root blueprint** immediately—not the old city and not another plain folder tree.

**On screen:**

- One project-core artifact labeled with actual project name and indexing status.
- A bounded set of top-level **module stations**: real root folders, workspaces/packages, and a clearly labelled group for root files.
- Distinct stations for services, API, UI, tests, config, data, etc. **only when supported by metadata**; generic folders remain neutral.
- A legible overview with authentic counts and source facts; optional dependency hints on hover/selection.
- All additional entries accessible through complete tree/list/search; no hidden files.

**Example (illustrative, not hardcoded):**

```text
Project: Lazify
Project Blueprint [index current]

           [API / routes]      [Agents]
[Workspace]         [PROJECT CORE]       [UI]
           [Tools]             [Tests]

Left: root folders / all files        Right (after selection): Agents details
```

This is *placement semantics*, not a request to draw connected UML boxes. The actual interface uses tactile isometric artifacts. **Do not draw all import edges at rest**; selecting `Agents` reveals only its relevant, supported relationships.

### Root selection behavior

- **Hover / keyboard focus:** highlight artifact; show exact name, type and counts in a compact preview.
- **Single click / Enter on selected item:** select + open inspector; do not auto-fly away.
- **Double-click / `Explore` command:** enter child blueprint, preserve camera/focus in back stack.
- **Breadcrumb/back:** return to root with previous selection, layout and scroll position preserved.
- **Search hit:** jump directly to matching folder/file/symbol and update breadcrumbs without forced intermediate animations.

## 6. Folder/module blueprint (small or huge directories)

The **same visual language** applies when navigating into `src`, `components`, `agent`, or `Motor`. No new skyscraper view. The center uses meaningful grouped stations; the full list remains in the explorer.

### Grouping algorithm (deterministic, source-backed)

1. Use the project index; **do not rescan or parse inside React render components**.
2. Preserve **actual immediate child directories** as first-class entries. Show their true paths and clearly state whether file counts are direct or recursive.
3. Group **direct files** into *virtual collections* by grounded role (components, routes, services, tests, configs, documents, other). Collections must be visibly tagged `Collection`, never masquerade as real folders.
4. If too many groups, show an ordered subset of at most **6–9 major artifacts initially** with an explicit `Browse all (N)` or `More groups` access point. Grouping and selection must be stable across refreshes.
5. Let users switch to `By Folder` / `By Type` / `Alphabetical`; enable `By Feature` or `By Dependencies` only when evidence is available. Keep the physical path authoritative.
6. Selecting a collection changes the scoped **file list** and optionally focuses the cluster in the schematic; it does **not** generate hundreds of file artifacts.
7. If the folder has only a handful of files, show those files individually when the layout can remain legible.

**Scale policy (configurable UX budgets, not hard backend limits):**

| Scope | Blueprint default | Complete access |
|---|---|---|
| 1–12 items | Show individual meaningful items | All files in tree/list |
| 13–50 items | Show 4–8 semantic groups + selected items | Search + all files |
| 51–500 items | Show up to 6–9 grouped stations; no 1:1 scene mapping | Virtualized complete item list |
| 500–10,000+ items | Same bounded visual complexity; lazy metadata, indexed search, staged render | Virtualized list and direct path navigation |

An `Other` collection must be searchable, explorable, and subdividable using defensible filters when large; it must never become a black hole. A user must find **any indexed file** without relying on 3D navigation.

### Example: folder with hundreds of files

`src/components/agent (200 files)` → show `monitor`, `modals`, `preview`, `shared` if those are **real subfolders**, plus role-based collections for direct files. Selecting `monitor` shows its verified summary; selecting a named file opens its File Blueprint. **No 200 file buildings**.

## 7. File Blueprint: the main deep-reading experience

A selected file becomes a focused **technical blueprint** using the same artifact kit, not an interior of an office building.

### Context-sensitive categories

Show categories only if they exist in the file or are meaningfully supported:

- **Imports / external dependencies**
- **Types / interfaces / classes / declarations**
- **Inputs / parameters / props**
- **State / hooks / lifecycle** (framework-specific)
- **Functions / methods / core logic**
- **Effects / side effects / external I/O**
- **Render / return / outputs**
- **Exports**
- **Tests / usages** (as related metadata, not invented file-local sections)

A Python or C# file should not display React hooks or JSX zones. A simple `.json` file should not be treated as a function graph. An unsupported file should show accurate metadata, readable content and a clear `Limited analysis` message.

### Layout grammar

- Center file identity artifact with filename and known role.
- Surround with **5–8 grouped semantic artifacts** when available, placed in stable bounded positions; avoid arbitrary force-layout scatter and infinite arrows.
- The left outline enumerates the actual symbols/items **with exact names and source line anchors**.
- Selecting a group shows its items in the list and an explanation, with only **relevant connections** illuminated.
- The right dock shows purpose, inputs, output, calls/references, confidence/evidence and code preview (when available).
- Exact line and source path are one interaction away. Don't require a model animation to access code.
- For files with many symbols (100+), the central scene still displays grouped artifacts, **not one prop per symbol**. The outline/search stays complete and virtualized.

### Modes (one underlying graph, different questions)

| Mode | Purpose | Default visible relationships |
|---|---|---|
| **Structure** | What is declared here? | Internal category organization, optional focused links |
| **Flow** | What happens from a chosen entrypoint/event? | Only resolved steps for chosen trace; no imaginary runtime order |
| **Dependencies** | What does this file import/call; who uses it? | Filtered imports/calls/usages with provenance |
| **Explanation** | Explain intent and key responsibilities | Source-backed text; optional AI enrichment clearly labelled |
| **Changes** | What changed in the indexed file? | Actual diff/history evidence when available |

**No global spaghetti graph.** A File Blueprint is closer to a layered functional instrument panel than to a traditional flowchart.

## 8. Symbol detail, explanations and trust

When an individual symbol is selected (function, class, route, hook, variable):

- Display name, signature/type, enclosing file, source line range, and resolved references.
- Explain **what it is** (static fact) separately from **what it does** (analysis / possible AI interpretation).
- Show caller/callee/import relationships only when supported; distinguish:
  - `verified-static` (source-backed),
  - `observed-runtime` (instrumentation data),
  - `inferred` (labelled AI/heuristic suggestion),
  - `unresolved` (not confidently traced).
- Never imply a complete runtime flow from static call references alone.
- Clicking evidence opens source at the relevant path and line. If source moved, show stale/unresolved state rather than pretend navigation succeeded.
- AI is optional. The structural experience works without AI or network access. Explain what is known before asking an agent to infer missing intent.

## 9. Interaction and usability contract

| User action | Expected result |
|---|---|
| Click artifact | Select; highlight linked outline entry; update inspector; no surprise navigation |
| Double-click / Explore | Enter child folder/file blueprint with short transition |
| Click category icon | Filter left outline to that category and highlight its active artifact |
| Click symbol in left outline | Focus corresponding artifact/category and show exact code context |
| Hover | Lightweight preview only, no full reflow; mouse is not required |
| Search | Search names, paths and indexed symbols; results directly open/focus in correct scope |
| Trace | Ask user to select an entrypoint; show only supported steps, source evidence |
| Back / breadcrumb | Restore earlier scope, search/filter, selection, scroll and camera bookmark |
| Collapse inspector | Expand work area without losing selection |
| `Open in Code` | Open exact file/line via supported Lazify/Chain workflow |
| Keyboard / accessibility | Full tree/list navigation, clear focus, accessible names, non-3D alternative |
| Reduced motion | Disable fly-through/transitions; retain instant scope change |

Do not overload single clicks with camera travel. Do not require excessive zooming to read basic names. Prefer pinned labels in the inspector over labels floating at arbitrary 3D angles.

## 10. Visual-density and performance guidelines

**Initial UX targets (tune through real tests):**

- Root/folder canvas: **up to ~9 major artifact models** visible before aggregation.
- File blueprint: **5–8 major category models** at a time; smaller or empty files render fewer.
- Persistent labels: ideally **5–8**, no collisions; full names available in outline/inspector.
- Visible relationship lines: **none or a handful by default**; selected node/trace only, with clear direction and legend.
- Do not animate every connection continuously.
- Render models on demand, instance shared GLB geometries, cap draw calls, test low-end laptop mode, and dispose of hidden resources.
- Fast first useful view: show accurate list/metadata while 3D assets load; never block source navigation behind shaders or geometry.
- Small-screen/low-power fallback: 2D semantic blueprint or structured list; **not** a broken half-visible 3D canvas.
- Avoid relying on unsupported CORS/CDN requests in the packaged desktop build. Bundle production art assets locally.

**Do not confuse drawing budget with data limits:** the full indexed graph may have tens of thousands of symbols while the view renders 6–9 aggregated artifacts.

## 11. Data contract and architecture boundaries

**Keep one canonical project graph** independent of the renderer. The same graph drives the tree, blueprint, inspector, and MCP tools. Example *conceptual* types (adapt to the existing repository, do not invent parallel stores):

```ts
type GraphKind =
  | 'project' | 'directory' | 'file' | 'package' | 'module'
  | 'import' | 'type' | 'class' | 'function' | 'hook'
  | 'route' | 'state' | 'effect' | 'render' | 'export'
  | 'test' | 'unknown';

type BlueprintScope = {
  graphNodeId: string; // stable ID in canonical project graph
  view: 'root' | 'folder' | 'file' | 'symbol';
  grouping: 'folder' | 'type' | 'alphabetical' | 'feature' | 'dependencies';
  selectedNodeId?: string;
};

type BlueprintDisplayItem = {
  id: string;            // stable graph or virtual-group ID
  kind: GraphKind | 'virtual-collection';
  label: string;
  count?: number;
  assetKey: string;       // purely visual: from the asset registry
  sourceNodeIds: string[];
  isVirtual: boolean;    // prevent invented filesystem hierarchy
};
```

**Boundary:** Project reader/parser/indexer → canonical semantic graph → scoped blueprint selectors → UI/renderer. Keep rendering presentation-only. Geometry, icons and grouping choices do **not** mutate the physical repository or invent call relationships.

**Chain SDK:** Continue using the project's actual Chain-based architecture for native access. Inspect confirmed capabilities first. If filesystem watch/read, source navigation, local persistent graph storage, or agent transport is missing, make a **minimal Chain capability request** using the established Mneme / Lazify-Chain workflow (requirements, contract, implementation, tests); never bypass Chain with ad-hoc native code. Do not assume an API or method exists merely because an older doc proposed it.

**MCP/AI:** Agents query scoped semantic graph data and source evidence; avoid providing one giant prompt or asking LLMs to fabricate the canonical topology. Keep code local unless user explicitly authorizes scoped sharing. Avoid indexing secrets and generated files by default.

## 12. Implementation phases — migration without rebuilding Lazify

### Phase 0 — Audit and protect

- Read working-branch root `AGENTS.md`, Code Atlas source, current renderer, graph/indexer, asset registry, and current Chain SDK contract inventory.
- Identify screens using city/district/floor/room assumptions and the data they consume.
- Record the base screenshot, current graph/search correctness, and working flows as regression baselines.
- Define a reversible **`blueprint-first` feature flag**. Keep old city code available temporarily only as fallback/rollback; **do not ship both as two competing primary navigation modes**.

**Done when:** The existing root navigation and data flow are understood, protected by tests, and the new feature can be toggled without data loss.

### Phase 1 — Blueprint visual system (synthetic data)

- Build reusable root/folder/file scoped canvas shell and focused inspector.
- Define semantic icon/model asset registry and at least **6 distinctive prototype artifacts** (directory/module, component, service/function, dependency/import, state/data, route/output).
- Reuse art materials where appropriate; do not spend this phase polishing 100 unique assets.
- Implement selection, hover/focus, keyboard navigation, breadcrumbs, search outline, reduced-motion support.

**Done when:** A user can explore a fictional project root → folder → file in the new blueprint UI without any city or cutaway-office dependency, and source locations are clearly labelled as sample data.

### Phase 2 — Real root and folder graph

- Bind root/folder panels and semantic groups to the actual index.
- Keep true directories distinct from virtual collections, counts accurate, and every file discoverable.
- Verify 10 / 200 / 1,000+ file fixture scenarios and source navigation.

**Done when:** A developer can find a known file in a large codebase using blueprint, tree, or search with no label collisions or forced 3D traversal.

### Phase 3 — File structure and source-backed evidence

- Generate language-appropriate categories and source ranges from parsed symbols.
- Connect selected items, exact line navigation, inspector, and available relationship provenance.
- Avoid fabricated code paths or framework-specific sections on unsupported files.

**Done when:** The blueprint accurately explains a real React/TypeScript and at least one non-React file type, with direct source links.

### Phase 4 — Flow, dependency and optional agent enrichment

- Add filtered call/import/dependency tracing from verified graph edges.
- Integrate optional agent explanations through existing Chain/Lazify workflows and label inferred claims.
- Add scoped changes/freshness indicators where index support exists.

**Done when:** A user can start from a real entrypoint, inspect supporting evidence, and open each verified source reference; incomplete analysis is plainly labelled.

### Phase 5 — Art polish and production validation

- Refine the small semantic GLB kit to the approved restrained dark 3D mood; optimize models and loading.
- Measure readability, navigation time, frame stability and resource use on real laptop hardware.
- Test fallback modes, accessibility, rollback, and no regression to other Lazify pages.
- Remove obsolete city/floor view implementations **only after** parity is verified and owner approves the pivot.

**Done when:** The design is clearly useful in a real repository, not merely attractive in a screenshot.

## 13. Acceptance tests (agent must demonstrate)

1. **First project load:** Opening a repo shows a root **Blueprint**, not an auto-generated city; module names/counts match indexed data.
2. **Unknown folder:** A user can expand an unfamiliar nested path, distinguish real directories from virtual groups, and open a specific file.
3. **Large scope:** A folder with 1,000+ files keeps bounded central visuals, no overlapping labels, and complete searchable file access.
4. **File semantics:** `AgentMonitorPanel.tsx` shows only discovered imports, components, hooks, functions, effects, etc.; counts reconcile to the index.
5. **Other languages:** A C# controller, Django/Python module, or config file does **not** invent React-specific symbols.
6. **Trace integrity:** Edges are filtered, directional and attributed; unknown dynamic/runtime hops remain unresolved rather than marked verified.
7. **Direct source:** Any selected indexed symbol has a working source action and a clear stale-source fallback.
8. **Navigation:** Back restores selection and position; search bypasses intermediate scenes; keyboard controls work without a mouse.
9. **Visual quality:** Semantic assets are distinguishable by geometry/icon/label; no label stacks, repetitive skyscrapers, or always-on spaghetti connections.
10. **Integration:** No direct native bypass of Chain SDK, no required AI connection, no accidental data upload, no Lazify shell regressions.

## 14. Explicitly out of scope for this pivot

- A new IDE/editor or an LLM-generated replacement for accurate source parsing.
- Full runtime execution simulation from static analysis.
- Rebuilding every Lazify navigation screen or creating a second application shell.
- A standalone 3D engine in Chain SDK; visualization is a Lazify responsibility.
- Building a huge new model collection before validating the information architecture.
- One visual node per file or one giant root diagram with thousands of links.

## 15. Migration / supersession checklist

These earlier ideas are **retired as defaults**:

| Earlier document / concept | Replace its default presentation with |
|---|---|
| `LAZIFY_CODE_ATLAS_AGENTS_UPDATED.md` — world/district rendering guidance | **Root/folder/file blueprint**; retain general agent workflow and source-evidence rules |
| `CODE_ATLAS_UX_REDESIGN.md` — project city + district campus + file studio | **Blueprint at every scope**; retain labeling, readability, accessibility constraints |
| `CODE_ATLAS_SCALING_BEHAVIOR.md` — district/neighborhood buildings | **Bounded semantic artifacts + complete searchable list**; retain deterministic grouping and scaling logic |
| `CODE_ATLAS_CITY_TO_BUILDING_UX.md` — city → building → floor → room | **Root Blueprint → Folder Blueprint → File Blueprint → Symbol Inspector** |
| `Lazify_Cutaway_Building_3D*` assets | Legacy optional visual assets; **not required for the new default** |

**Agent should add a one-line pointer from the feature `AGENTS.md` to this file** to prevent future work from resurrecting the city/cutaway design. Preserve old specifications for history until migration is stable, but mark their conflicting UI guidance superseded.

## 16. Next agent task (copy/paste)

> Implement **Phase 0 and Phase 1** of `LAZIFY_CODE_ATLAS_BLUEPRINT_PIVOT.md` on the actual Chain-based Lazify working branch. Replace the default root-city mental model with an isometric **root project blueprint** using reusable semantic mini-models and clear labels, and make root → folder → file navigation work on synthetic data. Preserve the existing shell, search/list/inspector patterns, respect Chain SDK boundaries, and add keyboard + reduced-motion equivalents. Do **not** build new 3D skyscrapers, one-node-per-file visuals, or a giant UML graph. Report changed files, demo path, screenshots, test evidence and any capability requests. Stop for visual approval before connecting every real project type or removing the legacy renderer.

---

**One-sentence product rule:** *The blueprint should explain what a project contains and how its parts interact, with visual recognition and source evidence—not force a developer to tour a city to find code.*
