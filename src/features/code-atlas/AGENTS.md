# Lazify Code Atlas — Agent Instructions and Feature Roadmap

> **What Code Atlas analyzes and how its root is organized is governed by `docs/features/code-atlas-full-stack-blueprint.md`** (V2: screens, APIs and journeys from detected entry points, not folders). `docs/features/code-atlas-blueprint-pivot.md` still governs the blueprint visuals and per-folder/file drill-down. The city, district-campus, cutaway-building and floor/room guidance in this file and in `docs/features/code-atlas-building-ux.md` is **superseded as the default UI**; their security, graph, evidence, Chain SDK and performance rules still apply. Do not resurrect the city or building as the default.

> Status (2026-11-01): Phases 0–1 built; Phase 2 (real projects) and a first Phase 5 slice (agent tools over MCP) built and checked against lazify-chain itself (see §13). No exit gate has been run with an unfamiliar tester.  
> Owner: Lazify application. Runtime/integration foundation: **Chain SDK**.  
> This is a feature-scoped instruction file. **Do not replace Lazify's existing root `AGENTS.md`**; preserve its rules and link to this document from the root instructions.  
> Reference prototype: the standalone `Lazify_3D_Showcase.html` from the asset kit (CDN Three.js, sample data only; not kept in the repo). Assets: `asset/code-atlas/`. Feature doc: `docs/features/code-atlas.md`.

## 0. How an agent must begin each session

1. Read the *actual checked-out branch*, its root `AGENTS.md`, README, package manifests, feature boundaries, tests, and the current Chain SDK version. Do not trust an older public `main` branch over the working migration branch. The public Lazify repo previously used Electron; the **target design is the Chain-SDK-based Lazify application**. Never add a new Electron/native integration because an old README mentions it.
2. Read Chain SDK's root `AGENTS.md`, `docs/ARCHITECTURE.md`, and `docs/CAPABILITY_WORKFLOW.md`, plus relevant existing capability contracts. Respect the application → Chain SDK → Chain Core → native runtime boundary.
3. Inventory **confirmed available** vs **missing or insufficient** capabilities. Do not invent `desktop.workspace`, `desktop.agentServer` methods, arguments, event signatures, or database APIs. The examples below describe desired behavior, not verified public APIs.
4. Inspect existing Lazify UI patterns, design tokens, navigation, installed libraries, existing agent integration, storage, and tests before proposing new dependencies.
5. Work only on the **next uncompleted phase**; provide a short plan, concrete changed files, risks, test results, and unresolved Chain requests. Never begin all phases in one pass.
6. Avoid speculative framework work. Missing reusable native capabilities are requested from Chain via the established capability-request workflow. Lazify owns the project's analysis and visual behavior.
7. Never mark a phase complete based solely on passing unit tests or attractive screenshots: verify its user-facing acceptance scenario with a real local project.

## 1. Product thesis

**Code Atlas** is Lazify's interactive, game-like project explorer. A developer can enter an unfamiliar repository and **see its architecture, move through its modules, trace actual source relationships, and jump directly to the corresponding code**. The primary goal is faster, more confident understanding of existing systems — not generating diagrams or replacing an editor.

### Jobs to be done (priority order)

1. "I opened this repository for the first time; where are the meaningful pieces?"
2. "What happens when this API endpoint, screen, or action runs?"
3. "Why does this service depend on that module? Show source evidence."
4. "If I modify this function, what may be affected?"
5. "What changed in the architecture since I last viewed it?"
6. "Can my coding agent inspect and explain this same project model without re-reading everything?"

### Non-negotiables

- **Game-like exploration, not UML**: avoid generic box-and-arrow canvases, flowchart nodes, spreadsheet grids, or endlessly sprawling force graphs as the main view.
- **Useful before AI**: structural graph extraction and source navigation must work with zero agent connection.
- **Source-backed**: distinguish verified static facts, inferred relationships, and observed runtime traces. Never claim a static call graph is a complete runtime trace.
- **Fast orientation**: guide users to relevant code; avoid decorative animations that obstruct comprehension.
- **Chain-first**: native operations flow through Chain SDK; request capabilities instead of bypassing it.
- **Privacy first**: project data remains local unless the user explicitly chooses to send scoped content to an agent/provider.
- **No feature regressions**: existing Lazify project/terminal/agent workflows must continue to work.

## 2. Locked UI direction — **Isometric Code World**

Build a **real-time 3D, isometric, stylized cyber-city/diorama** with actual selectable GLB buildings, viewed initially with an angled orthographic camera. This is **not** first-person free roaming, a realistic city simulator, or a replacement for accurate code views. The visual world is a navigable index over a canonical semantic graph.

### Three depth levels (not three independent data models)

**World / Project overview**
- The repository appears as one coherent world on a bounded floating platform.
- A **district** represents a meaningful module, package, framework area, or well-defined directory group (e.g., API, Services, Domain, Data, UI). Grouping is driven by code facts and can be corrected by the user; do not assume folder names alone imply architecture.
- District appearance varies by role: service towers, API gateways, storage vaults, UI workshops. Different **architectural meanings** are visually distinct, not merely different colors.
- Elevated **conduits/bridges** show selected important relationships. Do not show every import edge at once. Reveal filtered edges on hover/selection.
- HUD shows project name, index status, breadcrumbs, search, legend/filter toggle, viewpoint controls, and an unobtrusive minimap.

**District / Module interior** (superseded: a district opens as a cut-away building with floors, per `docs/features/code-atlas-building-ux.md`; the text below describes the earlier blueprint, still used while a journey plays)
- Entering a district is a short camera zoom/dolly transition (with reduced-motion alternative). Buildings now represent **files, classes, or cohesive symbol groups** depending on density.
- Group large directories into labelled blocks; do not instantiate thousands of buildings simultaneously.
- Hover preview includes file name, purpose when known, path, symbol count, verified connections, and freshness.
- Selecting a structure reveals its inspect panel and source-navigation options.

**Inspection / Function & route journey**
- Selecting a route/function enters **Journey Mode**: focus on the particular supported call chain, with illuminated conduits and numbered waypoints through the same world.
- A right-side **Evidence Dock** shows source-backed steps: route → handler → service → data access, including filename and line number, confidence/status, and an action to open actual code.
- The user can select any waypoint, go to its source, step forward/back, return to the district/world, or ask the agent to explain the scoped chain.
- Do **not** represent inferred calls as solid verified paths. Use a dashed/different style for inferred, optional, external, or unresolved hops; put the provenance in the dock.
- For unsupported frameworks or dynamic behavior, say "unresolved" and show what was discovered rather than fabricate a complete journey.

### UI composition (desktop)

```
┌──────────────────────────────────────────────────────────────────────────┐
│  Lazify / Code Atlas     Project ▾    Search symbols...    Index ✓      │
├────────────┬────────────────────────────────────────┬───────────────────┤
│ EXPLORER   │                                        │ EVIDENCE DOCK     │
│            │        ISOMETRIC CODE WORLD            │                   │
│ Overview   │        (camera + world HUD)            │ Selected symbol   │
│ Districts  │                                        │ Source paths      │
│ Journeys   │        [gateway]──────[services]       │ Why connected     │
│ Bookmarks  │           \       [data vault]        │ Open in editor    │
│            │                                        │ Ask agent         │
│ Layers     │  [minimap]          [-] 100% [+]       │                   │
├────────────┴────────────────────────────────────────┴───────────────────┤
│  Breadcrumbs  / World / API / POST /quote   |  4 verified hops          │
└──────────────────────────────────────────────────────────────────────────┘
```

The ASCII only describes **screen regions**. The central world must be drawn as physical-looking isometric districts/buildings/paths, **not** these schematic boxes.

### Interaction contract

| Input | Expected behavior |
|---|---|
| Single click structure | Select, highlight, open concise Evidence Dock without teleporting camera |
| Double click / Enter | Enter district, inspect file, or follow context-specific primary action |
| Drag empty ground | Pan camera; never accidentally move architecture objects |
| Scroll / trackpad pinch, +/- | Bounded zoom; semantic level-of-detail labels adapt to zoom |
| Shift-drag / camera control | Optional constrained orbit/rotate if implemented; orthographic top-isometric remains default |
| Escape / Back / breadcrumb | Predictable, reversible navigation across world/district/journey |
| Search | Filter and focus matching symbol or file, offering keyboard navigation |
| "Follow request" | Build a source-backed Journey, show sequential waypoint animation and Evidence Dock |
| Toggle Connections | Show selected relationship categories only; default is **focused**, not all edges |
| "Open source" | Navigate to the exact file/line using verified existing Lazify editor/IDE integration |
| Space / accessible button | Optional focus/inspect shortcut without mouse dependence |

**No hidden-only interactions.** Tooltips, keyboard focus states, and labeled buttons must reveal what can be clicked.

### Visual language — initial target

- Atmosphere: dark navy night-map, soft atmospheric depth, restrained bloom, subtle animated signal traces.
- District surfaces: beveled floating ground tiles, distinct silhouettes, clear footprints and persistent text labels.
- Color encoding: cyan = routes/API, violet = UI, mint/teal = services, gold = domain/core, coral = data/storage, grey = unknown/unresolved. Always pair color with icons/text/shape.
- Selected object: brighter outline + visible focus column; hover indicates interactivity without disorienting motion.
- Paths: thin energy conduits with a visibly brighter active journey; verified vs inferred visually distinguishable.
- HUD uses crisp readable typography, clean hierarchy, and restrained motion; **80% developer tool, 20% sci-fi** rather than visual noise.
- Reduce labels and geometry at far zoom; detail reappears when approaching. Show aggregate counts before individual instances.
- A motion-reduced, high-contrast, accessible flat **inspection/list alternative** is required; do not force GPU-heavy visuals as the only route to source code.

### Rendering decision

- **V1:** Prefer **Three.js / React Three Fiber** (subject to actual Lazify frontend compatibility and a performance benchmark), using original reusable **GLB/glTF models** backed by a deterministic scene graph. SVG/Canvas is acceptable for HUD and accessible fallback, **not as a replacement for the primary real-time 3D world**. Avoid unnecessary 3D physics, free-roam, character controllers, full game engines, or costly asset pipelines.
- For dense scenes, use instancing/batching, culling, scene-level label management and LOD. Geometry and labels are derived from stable semantic IDs, not arbitrary filenames-as-positions.
- Use a deterministic stable layout with saved user camera positions and bookmarks. Layout changes between refreshes must be minimal to protect spatial memory.
- The **visual renderer never owns the truth**. It consumes semantic nodes, edges, layout metadata and presentation states.
- Provide a scene-independent list/detail fallback and automated navigation tests.

### Explicit anti-patterns

- `folder -> rectangle -> line -> rectangle` as the primary feature.
- Rendering all imports by default (spaghetti world).
- One building per function at project/world scale.
- Bright effects covering labels/source evidence.
- AI-invented labels, file locations, call chains, or arbitrary JSON world generation.
- A beautiful fly-through that takes longer than directly opening the file.
- Massive upfront texture/model/art pipelines before the core investigation flow works.

## 3. Canonical graph — facts first, visuals second

Model *source truth* separately from world presentation.

**Required minimal records**

- `Project`: workspace identity, root reference, indexing version, parser coverage, last successful index.
- `Node`: stable ID, kind (`package|directory|file|module|class|function|route|type|external`), display name, canonical relative path, parent ID, source range if available, parser provenance, hash/revision.
- `Edge`: stable ID, `from`, `to`, kind (`contains|imports|exports|calls|implements|routes_to|reads|writes|references`), evidence/source range, confidence (`verified|inferred|observed`), resolution status.
- `IndexEvent`: affected files/nodes, revision, warnings, timestamp.
- `WorldLayout`: keyed by semantic ID, world/district coordinates, user overrides, camera/bookmark state. This is presentation metadata, not source truth.

**Rules**

- Never use node positions as primary identities. Maintain stable IDs across moves/edits when resolvable; support explicit remapping for renames.
- Keep scopes distinct: directory containment ≠ runtime calls; import ≠ invocation; route configuration ≠ observed execution.
- Every verified edge must include source evidence. If evidence cannot be found, mark unresolved/inferred.
- Persist graph snapshots/index revisions locally for incremental changes and recovery.
- Treat dynamic reflection, DI, magic frameworks, generated code, callbacks and external services as *possibly unresolved*.
- Architecture clustering is **a projection** over the graph; preserve ability to inspect actual paths and relationships.

## 4. Source analysis strategy

**Start with one well-supported language ecosystem** (TypeScript/JavaScript). Do not market universal code comprehension in V1.

Initial supported extraction:
1. Files/directories, selected manifests, build/package configuration, import/export relations.
2. Named symbols and source ranges, classes/interfaces and functions.
3. Framework-specific routes only after a supported adapter is demonstrated on real fixtures.
4. Static call relationships when statically resolvable; annotate unresolved calls.
5. Targeted journeys from known entry points; keep a visible evidence record for each hop.

Recommended candidate analyzers to **evaluate**, not install blindly: TypeScript compiler API / ts-morph for TS/JS and Tree-sitter for later language adapters. Keep parser adapters separated by language/framework with a common normalized graph output. Never send an entire repository to an LLM to reconstruct the graph.

**Incremental indexing:** hash files; ignore VCS/build/dependency directories by default; debounce native watch events when available; reparse changed files; recompute affected edges; update only impacted view objects. For V1, manual refresh is acceptable if workspace watch is unavailable; watch is not a blocker for the first demo.

## 5. Chain SDK ownership and capability requests

**Chain SDK owns** permissions, approved project-root access, local data facilities, file-watch events, native-window functionality and localhost agent transport *where available*. **Lazify owns** parsing, graph reasoning, world rendering, UX, MCP tool semantics, prompts, and scoped source navigation.

Before writing native code, check actual Chain capability contracts and test status. **Do not presume any named API exists** from this document.

| User need | Preferred route | Gate |
|---|---|---|
| Choose and read a project directory safely | Existing capability if adequate; otherwise request read-only Workspace/Directory capability | Required for real projects |
| Discover files and nested folders | Chain file-tree access scoped to selected root | Required |
| Watch source changes | Existing events; otherwise request bounded filesystem watch | Later; manual refresh first |
| Persist graph/index | Existing Chain storage/DB capability if adequate | Required for persistent V1; in-memory vertical slice allowed |
| Run language analyzer helper | In-process parser first; request ProcessRunner extension only for justified CLI analyzer | Optional |
| Expose agent tools over MCP | Reuse existing agent/local server support and Lazify MCP implementation | Phase 5 |
| Open file/line in editor | Reuse Lazify existing editor/external IDE integration or request a small cross-platform open-source-location contract | Inspect first |

### Exactly how missing capabilities are handled

1. Record the real Lazify scenario, existing workaround limits, required semantics, security/performance constraints, and test cases in `docs/chain-sdk-requests/<NN>-<capability>.md` **inside Lazify**.
2. Label request `required-now`, `later`, or `rejected`. Never block the UI spike on an unneeded request.
3. Hand the request path to the Chain SDK agent, which follows Chain's `docs/CAPABILITY_WORKFLOW.md`: research → semantic `CONTRACT.md` + TS `contract.ts` → SDK/core/native implementation → wiring → tests → `chain update` → real app verification → documentation.
4. Verify capability detection and graceful unsupported behavior in Lazify on each target OS; don't fork platform paths in application UI code.
5. No direct Tauri/Electron/Node/native filesystem shortcuts in a Chain-consuming feature. If an old migration branch contains them, document and isolate existing legacy use, do not expand the bypass.

**First likely request:** safe read-only recursive directory listing, text reads, and stable workspace-root references. Request watch separately only when needed. Make path traversal, symlinks outside root, permissions, file sizes, ignored files, binary detection, cancellations and large repositories explicit acceptance criteria.

## 6. Agent / MCP contract

When enabled, Lazify MCP exposes **bounded, read-only, source-backed** project queries. Candidate tools (names provisional):

- `atlas.project_overview` — modules, status, warnings, supported languages.
- `atlas.find_symbol` — scoped search and stable IDs.
- `atlas.inspect_node` — kind, containing module, source range and evidence.
- `atlas.get_relationships` — filtered inbound/outbound edges with provenance.
- `atlas.trace_entrypoint` — conservative source-backed route/call investigation.
- `atlas.get_changes` — changed graph entities since a known index revision.
- `atlas.refresh_index` — explicit user-authorized local reindex, not arbitrary shell execution.

**MCP is a protocol interface, not the source of truth.** It reads the same graph used by the UI. It does not write an independent giant "blueprint JSON". Keep tool responses paginated and scoped; prompts include only the selected graph slice. Agent explanations are clearly labeled and may refer to citations/evidence; they do not silently overwrite verified graph records.

Local agent endpoints must default off, bind to loopback as permitted by the actual Chain server contract, use authentication/session authorization, validate workspace IDs and method permissions, impose request limits, avoid logging secrets and never expose arbitrary filesystem paths or execution tools through Atlas read-only endpoints.

## 7. Build order — vertical slices with exit gates

### Phase 0 — Reality audit and architecture spike

**Deliverables:** current-branch inventory; renderer decision record; capability matrix; a read-only Chain request if missing; user-journey storyboard; fixture project selection.

**Exit gate:** can identify current runtime, demonstrate an existing or requested path to safe workspace reads, and show approved isometric world interactions on **sample graph data**. Do not start by coding the whole analyzer.

### Phase 1 — Playable world prototype (UI first, synthetic data)

**Deliverables:** **one visually polished GLB-based Services district** with reusable original architectural assets, then a navigable isometric world: hover/select/enter/back, semantic zoom, source Evidence Dock, minimap/zoom, search/focus, journey highlight mock, keyboard navigation, motion reduction. Use fixture graph and clearly mark demo paths as simulated.

**Exit gate:** an unfamiliar tester can find the Services district, inspect a sample route, view its evidence panel and return home without instructions. Looks and behaves like a world, **not** a UML diagram.

### Phase 2 — Source scanner + trustworthy project map

**Deliverables:** Chain workspace adapter, JS/TS parser, normalized nodes/edges, ignored paths, stable IDs, source ranges, local index, graph-to-world mapping, real project loading.

**Exit gate:** open a real TS project; inspect a real file/building; see its actual imports and exact source path; unparseable files produce warnings, not fake graph entities.

### Phase 3 — Real journeys and impact investigation

**Deliverables:** supported route adapters, conservative call tracing, unresolved-edge states, graph filters, "What calls this?" and "What could change?" evidence views.

**Exit gate:** trace a known fixture route with verified hops and source locations; dynamic/unresolved hops are clearly distinguished and tested. No misleading complete-trace claims.

### Phase 4 — Live project intelligence

**Deliverables:** incremental index, revision diff, changed buildings, deterministic incremental layouts, saved camera/bookmarks; workspace-watch capability request only if actual SDK lacks suitable events.

**Exit gate:** modifying one service updates relevant graph parts without full scene regeneration, broken navigation or noticeable layout jumps; a full-refresh fallback remains.

### Phase 5 — AI + MCP exploration

**Deliverables:** read-only scoped MCP tools backed by graph index, opt-in local service, source-backed explanations, prompt templates for route explanation and impact review.

**Exit gate:** an external agent answers a route question with evidence from the same graph visible in Lazify; disabled MCP leaves Code Atlas useful; unauthorized access is rejected.

### Phase 6 — Polish, scalability, accessibility, release readiness

**Deliverables:** LOD, large-repo progressive indexing, performance instrumentation, shortcut guide, accessible fallback, translations if used by Lazify, OS verification, documented known limits.

**Exit gate:** pass performance/error/accessibility tests, existing Lazify regressions, and a five-task developer usability check; release only supported scope.

### Explicitly deferred

Free-roam characters, multiplayer, VR, photorealistic city assets, universal languages/frameworks, runtime tracing instrumentation, AI auto-editing code, real-time collaborative world editing, embedding a full IDE, autonomous execution from MCP, and building a new native graphics engine.

## 8. Definition of done and tests

**Functional tests**
- Opening a project cannot escape the approved root, including symlink/path traversal cases.
- Every rendered label maps to a stable semantic node and valid inspect action.
- Enter/exit, search, history, breadcrumbs and source opening work in keyboard/mouse flows.
- A verified edge has evidence; missing evidence cannot silently become verified.
- Index refresh handles file edits/renames/deletes, parser failures, invalid encodings and cancellations.
- Journey Mode never states a runtime path is complete when static resolution is partial.
- Unauthorized MCP clients cannot inspect any project.

**Experience and quality targets (initial hypotheses; benchmark on real devices, refine)**
- First interactive sample world renders within **2 seconds** after its fixture data is available on a typical development laptop.
- At least **30 fps** during pan/zoom on a mid-range development laptop, with **60 fps** as a polish target for small scenes; never trade readable labels for animations.
- At project scale, start with aggregated districts; use progressive reveal and hard scene budgets rather than thousands of simultaneous objects.
- A developer can locate a named module and open its source within **three deliberate interactions** after search.
- A user can follow a supported endpoint through verified hops and locate the underlying files without reading an entire repository.
- Reduced motion, keyboard access, focus visibility, color-independent status and a readable non-3D fallback are release gates.

**Tests required each applicable phase:** unit tests for graph and layout, fixtures for parser resolution, integration tests for Chain adapter and source navigation, visual/screenshot checks for world clarity, accessibility keyboard tests, and regression tests around existing Lazify navigation, terminals and agents. Follow the actual branch's scripts; don't execute obsolete Electron test commands on the Chain branch.

## 9. Working agreement for future agents

- Choose **user comprehension over graphic complexity**. A purposeful, navigable stylized city wins over a technically impressive world that hides code.
- Every PR must identify the user problem, phase/gate, graph contracts affected, any Chain request, verification and screenshots/recording when changing UI.
- Don't silently rename or replace root `AGENTS.md` or migrate unrelated Lazify systems.
- Do not create a separate native backend in Lazify without demonstrating why Chain SDK cannot serve the need.
- The visual design is intentionally opinionated. Changes that turn the world into a node-editor/flowchart require explicit product approval.
- Build the smallest demonstrable vertical slice first. Flag optional complexity before starting it.
- If current repository code disagrees with this document, report the mismatch and ask for a scoped architectural decision rather than silently guessing.

## 10. First agent instruction to execute

> Inspect the actual Chain-based Lazify working tree and Chain SDK contracts. Preserve existing application features and root agent rules. Complete remaining **Phase 0** reality checks, then implement **one polished Phase 1 Services district** using original interactive GLB assets and synthetic graph data: isometric camera/navigation, selection and fly-to, contextual inspector, and a **clearly fictional demo** journey. Prioritize a playable visual slice over another SVG diagram. Record any missing Chain capabilities as app-local request files; do not implement native work, parser frameworks, AI integration, or persistent storage until the proof of concept is validated. Submit screenshot(s), controls guide, test results, and any contract questions. Keep this file updated with factual phase status.

## 11. Reference material

- Chain SDK: https://github.com/Anuboost-Long/chain-sdk
- Chain architecture: https://github.com/Anuboost-Long/chain-sdk/blob/main/docs/ARCHITECTURE.md
- Chain capability workflow: https://github.com/Anuboost-Long/chain-sdk/blob/main/docs/CAPABILITY_WORKFLOW.md
- Lazify public branch (may lag the active Chain migration): https://github.com/Anuboost-Long/lazify
- Rendering candidates (decision still to be benchmarked): https://r3f.docs.pmnd.rs/ and https://threejs.org/


## 12. Approved visual prototype direction and asset pipeline (October 31, 2026)

- The owner likes the original five-model prototype asset kit: **Services Forge, Controller Spire, API Terminal, Component Arcade, Database Vault**. Treat it as a starting point, not production-ready art.
- **Do not regress to generic UML, rectangle-and-line diagrams, or flat SVG boxes** for the main blueprint. This is a playable, high-fidelity interactive developer world embedded within Lazify's existing dark-navy navigation shell.
- For each reusable archetype, version the **procedural asset source**, exported `.glb`, materials, preview, model metadata, licensing notes, and performance metrics. Generated buildings must have identifiable stable IDs and usable click/hover meshes.
- Raise visual quality through detailed models, atmospheric lighting, emissive windows/conduits, consistent district scale, environmental props, shadows/baked light where justified, legible 3D-to-HUD labels, and performance-budgeted bloom. The current geometries are a seed, not the visual target.
- Use a curated small reusable asset library with placement/style variants instead of requiring AI to create a unique 3D object per source file. The semantic graph chooses assets and connections; it must never be inferred from how the city looks.
- Build **one exceptional Services district first**, validate interaction and code-navigation usefulness, then generalize district generation. Maintain a low-spec and keyboard-accessible list/detail fallback.
- **Chain SDK ownership:** request missing file-system, watch, process, or other native capabilities using the established Mneme / Lazify-Chain capability-request workflow. Never bypass Chain SDK with feature-local native shortcuts.

## 13. Phase status (factual; update as phases land)

### Phase 0 — done (2026-10-31)

- **Runtime:** Tauri via Chain SDK (`chain dev`), React 19.3, Vite 8, Tailwind 4. No Electron code in this app.
- **Renderer decision:** Three.js 0.187 + React Three Fiber 9 + drei 10. GLBs load through drei `useGLTF`/`Clone`. Labels are plain DOM in the page's React tree, moved each frame by one projector (`components/world/SceneLabels.tsx`). drei `<Html>` is **not** used: under the app's `React.StrictMode` (which R3F 9 carries into the canvas) its per-label React roots throw `NotFoundError` on unmount in dev.
- **Capabilities:** `desktop.folders` already covers read-only workspace access: recursive `list` with `skipFolders`, `readText` with `maxBytes` (rejects before reading), `stat`, symlinks followed only inside a grant, and `watch`. `src/platform/folders.ts` (`projectReader`) already wraps it. **No Chain request is needed for Phase 2.** Ignore files (`.gitignore`) are not handled by Chain, by design; Lazify applies them.
- **Source navigation:** Lazify already has `openInEditor` (`src/platform/environment.ts`) and an in-app file route `getWorkspaceFileRoute(project, file, line)`. Phase 2 wires "Open source file" to one of these; it's disabled on sample data.
- **Fixture:** `src/features/code-atlas/lib/sample-project.ts`, a fictional "harbor-quotes" service. 5 districts, 19 files, 23 symbols, one journey (`POST /quote`, 7 hops, 1 inferred).

### Phase 1 — slice built, gate not yet run

Built: Tools → Code Atlas (`/tools/code-atlas`). It has a GLB world with all five archetypes on a floating platform; Services is the reference district. You can enter districts (towers in the same footprint), hover, select and fly to things, and step back with Esc. Also built: the evidence dock with `path:line` evidence and verified/inferred badges, focused/all connections, search with keyboard picking, a minimap, zoom controls, and the simulated journey (numbered waypoints, a dashed inferred hop, step controls). There's also an explorer and list view (the non-3D route), reduced motion, a WebGL-missing fallback, and en/cn/kh strings.

Not done yet:
- the unfamiliar-tester exit gate;
- the 2 s / 30 fps benchmark on a mid-range laptop;
- bloom and environmental props are on the Screens board only (V2 Step 9), not on the superseded city world.

**Owner decision (2026-11-01), overriding §2's interaction table for districts:** one click on a district opens its own blueprint scene, not a selection in place. Inside a blueprint, the other districts appear as gates on the facing edges, and file clicks still only select. The explorer and evidence dock can be hidden.

The colours now follow the §2 palette (decided 2026-11-03): the kit was regenerated with Services mint, API cyan and Data coral, and `DISTRICT_STYLES` and `blueprint/tones.ts` use the same hues.

### Phase 2 — built (2026-11-01), gate partly checked

- Real projects open from the page's project button; the scan, districts, folder tree, import evidence and ignore rules are described in `docs/features/code-atlas.md`. Checked on lazify-chain: 14 districts, every label tied to a real path, unresolved imports reported, nothing invented.
- Code Atlas moved out of Tools into the main sidebar (`/atlas`) as a headline feature, by the owner's decision.
- Not done: incremental re-scan on file changes (Phase 4), persistence of scans, languages beyond JS/TS.

### Phase 5 — first slice built (2026-11-01)

- MCP over `desktop.agentServer`, token per session, four read tools and two write tools (notes, journeys), writes off by default and labelled as the agent's. Checked with real HTTP calls against the running app.
- Not done: agent additions are kept in memory only; Lazify's own agent launcher doesn't add the server to Claude/Codex automatically yet.

### V2 Phase 0 audit — done (2026-11-01)

- Coverage matrix and parser decision are in `docs/features/code-atlas-full-stack-blueprint.md`. The current scanner is JS/TS regex with folder-name roles; it finds no screens, endpoints, API calls or cross-layer links. No V2 analyzer or UI is built yet.
- No Chain request is needed for reads. Roadmap: `docs/features/code-atlas-v2-roadmap.md`.

### V2 Step 1 — done (2026-11-01)

- `lib/detect-projects.ts` finds apps from manifests (`package.json`, `*.csproj`, `manage.py`/`pyproject.toml`/`requirements.txt`) and says what's missing when it can't classify. `scan-project.ts` puts the result on `graph.projects`. `NodeKind`/`EdgeKind` carry the spec §8 kinds; nothing emits the new node kinds yet, and the edge kinds only have labels (en/cn/kh).
- Not done: showing projects or the coverage summary in the UI (Step 3).

### V2 Step 2a — done (2026-11-01)

- `lib/analyze-typescript.ts` (with `ts-facts`, `ts-resolve`, `ts-context`, `ts-constants`, `file-routes`, `react-router-screens`) finds screens, components and `renders` edges with the TypeScript compiler API in syntax-only mode. It runs in `analysis-worker.ts` through `run-analysis.ts`; `analyze-workspace.ts` assigns files to projects and `scan-project.ts` stores the result in `graph.records`. No Node helper and no new native access: it parses text the scan already read through Chain.
- `graph.records` is not read by any view yet (Step 3). Existing folder views are unchanged.
- Checked on Admin_Portal, Infinity_MobileApp, lazify-chain and website/ (see the roadmap for counts and limits). Not done: API calls and actions (2b).

### V2 Step 2b — done (2026-11-01)

- `lib/http-primitives.ts` finds the shared HTTP client by data flow; `lib/ts-url.ts` reads URLs as text/env/hole parts; `lib/ts-callee.ts` resolves calls to project functions; `lib/api-calls.ts` attributes each call to a component, function or handler and emits `api_client_call` and `symbol` nodes with `requests`, `calls` and `triggers` edges into `graph.records`. `AtlasNode.request` holds method, base (env name or literal) and path.
- Env values are never read; `.env*` stay mapped by name only. Nothing links a call to an `http_endpoint` yet (Step 6), and no view reads `graph.records` (Step 3).
- Checked on Admin_Portal and Infinity_MobileApp; counts and limits are in the roadmap.

### V2 Step 3a — built (2026-11-01)

- Lenses (Screens, APIs & entry points, Journeys, Files) read `graph.records` and `graph.projects` through `lib/lens-model.ts`; plan, shipped list and limits are in `docs/features/code-atlas-lenses.md`. Files is the unchanged folder workspace. Not done: the 3D Screens scene (3b), and a scan of a real project in the native app.

### V2 Step 4a — built (2026-11-01)

- `lib/csharp-syntax.ts` (facts from a Tree-sitter tree), `lib/csharp-routes.ts` (ASP.NET Core route composition), `lib/analyze-csharp.ts` (endpoints, handlers, auth, jobs), `lib/tree-sitter-parsers.ts` (lazy runtime and grammar). `analysis-worker.ts` dispatches by project language. New dependency `@vscode/tree-sitter-wasm` 0.3.1, pinned. Checked on Portal_MobileApp_API: 584 endpoints = 584 route attributes. Not done: services and data (4b), minimal APIs, conventional routing. Details in the roadmap.

### V2 Step 3b — built (2026-11-02)

- The Screens lens has a 3D board (`components/lens/ScreensScene.tsx`, stages in `lib/screens-scene.ts`) beside the list; it renders lens-model rows only and caps each level at `MAX_PADS`. Details and limits are in `docs/features/code-atlas-lenses.md`.

### V2 Step 4b — built (2026-11-02)

- `lib/csharp-classes.ts` (class index, partial merging, stable method ids), `lib/csharp-chains.ts` (typed-receiver call following, DI registrations, `DbSet` reads and writes), `lib/endpoint-chain.ts` (pure chain for the endpoint detail). C# is analysis level `calls`; `ANALYSIS_VERSION` 4. Checked on Portal_MobileApp_API; numbers and limits are in the roadmap.

### V2 Step 5a — built (2026-11-02)

- `lib/python-syntax.ts` (facts and small expression trees from a Tree-sitter tree), `lib/python-modules.ts` (module index and name lookup through imports), `lib/python-views.ts` (verbs, actions, permissions), `lib/python-urls.ts` (URL configuration walk), `lib/analyze-python.ts` (nodes and edges), `lib/tree-sitter-parsers.ts` (lazy C# and Python parsers; replaces `csharp-parser.ts`). Checked on rent-trace/back-end; numbers and limits are in the roadmap. Not done: calls from views to services and models (5b).

### V2 Step 6 — built (2026-11-02)

- `lib/match-calls.ts` pairs client calls with server routes (`routes_to` edges, inferred unless the user confirmed the app-to-server link, then verified for exact paths). `createLensModel(graph, links)` takes the confirmed links; `hooks/use-atlas-lens.ts` keeps them per project. The call detail, endpoint detail and Journeys trace show the match and carry on into the handler, calls and data. Details and numbers are in the roadmap. The shared-client detection also reads `fetch(`${BASE}${path}`)` wrappers.

### V2 Step 7 — built (2026-11-02)

- `lib/atlas-agent-records.ts` and the new `atlas_*` tools (projects, screens, screen, endpoints, endpoint; find and inspect cover records). `lib/scan-cache.ts` and `lib/scan-fingerprint.ts` save a scan under the app's data folder and decide when it is still right; `hooks/use-atlas-source.ts` shows the saved map first, refreshes behind it and re-scans when the folder watch reports a change to a scanned file. Numbers and limits are in the roadmap.

### V2 Step 5b — built (2026-11-02)

- `lib/python-chains.ts` follows what a view calls (`self.` methods, `Class.method`, imported functions, package re-exports) and the Django models it reads or writes through `Model.objects`, plus a viewset's `queryset`. `python-syntax.ts` now keeps each function's calls. Python is analysis level `calls`; `ANALYSIS_VERSION` 5. Checked on rent-trace/back-end: sign-in reaches `SignInThrottle`, `UserCredential`, `AuthSession`, `RefreshToken` and `Ban`; numbers and limits are in the roadmap.

### V2 Step 5c — built (2026-11-02)

- Python chains understand typed locals and annotated parameters (`x.save()`, `Service().run()`), serializer `Meta.model`, signal receivers and Celery tasks (inferred `triggers`), `urlpatterns` built with `+` or `format_suffix_patterns`, lambda views, DRF's API root and Django generic views. Details, the real-project check and the limits are in the roadmap. `ANALYSIS_VERSION` 6.

### V2 Step 4c — built (2026-11-02)

- C# minimal APIs (groups, lambda handlers with injected parameters), conventional routing, global auth (`RequireAuthorization` on controllers, `FallbackPolicy`) and generic repositories (`IRepository<T>` bound to the entity). Checked on Portal_MobileApp_API: unchanged except two real `DbSet<T>`-parameter writes; the other forms are fixture-only. `ANALYSIS_VERSION` 7.

### V2 Step 7b — built (2026-11-02)

- `lib/facts-cache.ts` keeps per-file parse results in a long-lived analysis worker, so a refresh parses only changed files (C# analysis 1.5 s → 82 ms on an unchanged Portal_MobileApp_API); `scan-cache.ts` prunes saved scans older than 90 days or beyond the newest 30. Reads and the folder graph are still redone on refresh. Details in the roadmap.

### V2 Step 7c — built (2026-11-03)

- The atlas MCP route shares the app's one local server with the lint bridge (they used to stop each other), and a running atlas server adds itself to new Claude and Codex sessions through `launch-extras` (config on the command line, token in the environment). Verified against the real `claude` and `codex` CLIs with a header-logging listener; not yet through the app's own terminal launcher.

### Native-app check — done (2026-11-03)

- Run in the real Tauri window on Portal_MobileApp_API. It found that the C# and Python workers failed in the webview (the grammar package needs `document` at import; fixed with a scoped stand-in) and that a failed analysis was being saved as a complete scan (no longer saved). With both fixed the app shows 584 endpoints and 2 jobs. 120 fps on this Mac with the 3D world drawing; the mid-range-laptop benchmark and the tester gate are still not run. Details in the roadmap.

### V2 Step 9 — built (2026-11-03)

- Spec palette on the district models and code (Services mint, API cyan, Data coral); an adaptive glow pass and a few lit survey stakes on the Screens board. Checked running in the native app; never looked at, since a hidden window can't be screenshotted.

### Light theme for the 3D world — built (2026-11-03)

- The Files-lens world and the district and file scenes follow the app theme like the Screens board already did: sky, fog and lights (`world/SceneSky.tsx`, shared), board, pads, backdrop, and the district and tower materials (`world/surfaces.ts`). Labels, chips, the minimap and the page controls now use the app's theme tokens (`bg-bg`, `text-text`, `text-muted`, `border-border`) instead of fixed dark colours. The superseded city and cut-away building stay night scenes.
- Checked in headless Chrome with software GL on the sample project (world and a district's files, light and dark; dark unchanged); the district-tower interior (`DistrictBlueprint`) and a real project in the native window were not looked at.
