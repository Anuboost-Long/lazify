# Lazify Code Atlas — Full-Stack, Multi-Language Blueprint

> **Status:** Implementation specification, not a claim that these analyzers already exist.
>
> **Decision:** Preserve the approved isometric 3D *screens-first* experience for frontend applications, while making backend APIs, events, jobs, services, and cross-project relationships **first-class**. Lazify must analyze a codebase from every relevant side, even when it has no screens.
>
> **Supersedes:** Earlier screens-only, folders-first, city/buildings/floors, and frontend-only interpretations. Retain Chain SDK integration and the restrained dark Lazify visual direction. Existing implementations must be audited before modification.

## 1. Product goal

**Let a developer start from something the application exposes and discover the source code that makes it work.**

- Frontend: **What screens can users see, what components build them, what actions run, and what APIs do they call?**
- Backend: **What endpoints/events/jobs does the system expose, what handles them, and which services, dependencies and data operations support them?**
- Full-stack: **How does a user action travel through the UI, transport, backend and response?**
- Source: **Where is the verified code for every displayed claim?**

**Not the goal:** build a decorative tree of every folder, force backend-only projects into fake screens, or pretend static source analysis knows every runtime path.

## 2. Application shape detection — never assume the repository layout

One workspace may contain:

1. A frontend-only app (React, Vue, Angular, Flutter, mobile, etc.).
2. A backend-only service (REST/GraphQL/RPC, serverless handlers, event subscribers, scheduled jobs).
3. A full-stack monolith (e.g. Next.js, Django, Rails, Laravel).
4. A monorepo with multiple frontend and backend apps plus shared packages.
5. Two or more separate repositories connected to the same logical application.
6. A library/CLI/worker with no screens and possibly no HTTP endpoints.

**Mandatory behavior:** detect apps/packages/projects, language(s), frameworks, entry points and relationships from project manifests, code and framework conventions. Folder names such as `controllers`, `api`, `screens`, `src` or `services` are hints, **not truth**.

If the analyzer cannot confidently classify the project, show **Unclassified / Explore source** and describe which evidence is missing. Never manufacture UI screens or endpoints.

## 3. The 3D root experience

### 3.1 Three root exploration lenses

Keep one shared 3D visual system and one project index; allow switching between:

| Lens | Primary 3D artifacts | First question answered | Availability |
| --- | --- | --- | --- |
| **Screens** | Pages, screens, views, routes the user can navigate to | What can users see and do? | If UI entry points exist |
| **APIs & Entry Points** | HTTP routes, GraphQL/RPC operations, event consumers, scheduled jobs | What can the backend receive or execute? | If backend entry points exist |
| **Journeys** | Verified or explicitly marked inferred links between a screen/action and an entry point | How does a behavior work across layers? | When relationships are discovered |

- In a frontend project, start in **Screens** by default. Screen tiles/models are the only primary elements in this lens.
- In a backend-only project, start in **APIs & Entry Points**, **not** an empty Screens world.
- In a mixed project, default to **Screens**, but make APIs equally accessible in one click. Persist a user's lens selection per project.
- For workers/CLI/libraries, show a meaningful entry-point or exported-API view; do not force a fake backend REST model.
- Supporting files (utilities, hooks, service classes, data models, types) do **not** become hundreds of top-level artifacts. Reveal them within a selected entry point or via search/source explorer.
- When entry points number in the hundreds, group by product domain, route prefix, feature or app. Keep the scene focused and searchable, never a visual wall of 100+ labels.

### 3.2 Visual direction

Use the approved dark Lazify shell with a premium, restrained isometric 3D presentation:

- Screens: miniature interface-shaped displays or panels; represent page purpose where possible.
- API routes: gateway/terminal-like modular assets, distinct from screen displays.
- Jobs/events: queue/clock/worker assets, visually distinguishable from HTTP.
- Selected entity: subtle violet outline; relationship trace: minimal cyan accent; warnings/unverified edges: neutral dashed styling or clear status indicator.
- Each 3D artifact must have a semantic icon and concise title. Do not use decorative lines as evidence of real dependencies.
- **3D for orientation, structured panels for reading**; do not force long method names or full payloads into 3D meshes.
- Maintain keyboard navigation, a high-density list view, search, low-motion and low-GPU alternatives.

## 4. Screen Foundation (select a frontend screen)

Selecting a screen reveals:

- **Components:** rendered children and key subtrees, with source references.
- **State/hooks:** props, state stores, hooks, subscriptions and derived data where analyzable.
- **User actions:** events/handlers that respond to interaction.
- **API calls:** outgoing HTTP, GraphQL, RPC and realtime calls that can be linked to the screen through imports or call relationships.
- **Files involved:** source files involved in rendering or supporting the screen.

Main screen model in center; readable side groups (Components / Actions / Hooks & State / APIs / Source), with selected-item relationships highlighted **on demand**. Source inspector stays one click away.

### Example (illustrative, not extracted)

`MotorQuoteScreen` → `VehicleForm`, `CoverageSelector`, `PremiumSummary` → `handleCalculate()` → `quoteApi.calculate()` → `POST /api/motor/quotes/calculate`.

The engine must identify which component/function actually triggers each call. Importing an API client does **not** prove the API executes during every screen visit.

## 5. Backend API Foundation (select a backend entry point)

A backend project deserves a detailed first-class blueprint, even without any frontend.

For **each endpoint or operation**, show:

- **Identity:** HTTP method + effective path; GraphQL operation; RPC method; event/topic; scheduled job or command name.
- **Registration:** router, annotation/attribute, framework route configuration or manifest with source location.
- **Entry handler:** method/function, controller, serverless function or consumer.
- **Middleware:** authentication, authorization, validation, rate limiting etc. only when code/config supports the connection.
- **Execution logic:** services, helper functions, orchestration, business rules, downstream calls.
- **Data & integrations:** repositories, ORM queries, raw SQL references, message publishers, external HTTP clients, storage/cache where statically identifiable.
- **Contracts:** parameter types, request/response schemas, status codes and error handling where available.
- **Callers:** known frontend/client calls, other services, jobs or external callers when evidence exists; otherwise **unknown**.
- **Source evidence:** path, symbol, line span and evidence kind.

### Example (illustrative)

`POST /api/motor/quotes/calculate`
→ `MotorQuoteController.Calculate()`
→ `MotorQuoteService.CalculatePremium()`
→ `TariffRepository.GetRate()`
→ `QuoteResult` response.

Treat this as one useful **trace**, not a guarantee that every conditional branch executes. Users may expand alternate branches.

### Standalone API service example

For an API-only ASP.NET Core or Django project, the main 3D atlas might show:

`Authentication` · `Motor` · `Travel` · `Claims` · `Policy` route groups.

Selecting `Motor` reveals its concrete endpoints. Selecting an endpoint reveals its handlers, services and data flow. **No frontend screen is required.**

## 6. End-to-end journeys (cross-layer tracing)

When a relationship can be resolved:

`Screen` → `UI event` → `frontend handler` → `API client` → `request` → `backend route` → `handler/controller` → `service` → `data/external systems` → `response` → `UI state/render`.

**Must handle partial traces.** For example, if an API URL uses a runtime environment variable or the backend lives in an unconnected repository, stop at `Unresolved endpoint` and explain what prevented linking.

### Cross-layer matching steps

1. Extract client request method, URL template, base URL/config and call-site symbol.
2. Extract server route method, effective path and route registration (including prefix/group composition).
3. Normalize paths and parameters without erasing meaningful versioning or method distinctions.
4. Use explicitly configured project links / deployment base URLs where appropriate.
5. Match method/path/contract; verify with code references; assign confidence and provenance.
6. Never mark a match *verified* based on endpoint-name similarity alone.

Support calls across apps/packages/repos with **stable project IDs** and explicit workspace mappings. Mark missing repositories/external services as external boundaries.

## 7. Multi-language, multi-framework analyzer architecture

**One canonical graph; multiple independent language and framework adapters.** UI rendering must consume normalized graph records, not language-specific parser objects.

### 7.1 Pipeline

```text
Workspace / linked projects
       ↓
Project & manifest discovery
       ↓
Language/framework detection
       ↓
Syntax parser + symbol resolver (per language)
       ↓
Framework entry-point extractor (per framework)
       ↓
Call/import/route/API relationship analysis
       ↓
Canonical graph + evidence + uncertainty
       ↓
3D Screens/API Atlas, Foundations, Journeys, Inspector
```

### 7.2 Adapter responsibilities

Every adapter declares supported capabilities rather than pretending to provide full semantic understanding:

- Supported languages, framework(s), versions/limitations.
- File/project discovery.
- Symbol extraction (classes, functions, methods, exports, imports).
- Framework-specific screen/route/operation discovery.
- Resolved call relationships where feasible.
- API client extraction (method, URL, call-site).
- Evidence sources, confidence and limitations.
- Incremental rescanning rules.

### 7.3 Planned support, staged rather than overpromised

| Language / ecosystem | Intended extraction | Suggested initial scope |
| --- | --- | --- |
| TypeScript / JavaScript | React/Next.js screens, components, hooks, fetch/axios, Express/Fastify/Next route handlers | **Pilot: first** |
| C# / ASP.NET Core | Controllers, Minimal APIs, attributes, DI service calls, EF Core references | **Pilot: first backend** |
| Python | Django/DRF URLconf/views, FastAPI decorators/dependencies, services | Next adapter |
| Java / Kotlin | Spring MVC/WebFlux controllers, services, repository links | Subsequent adapter |
| Go | net/http and selected router registration, handlers and calls | Subsequent adapter |
| PHP / Laravel | Route definitions, controllers, services and ORM relationships | Subsequent adapter |
| Dart / Flutter | Navigation routes, screen widgets, API clients | Subsequent adapter |
| Swift / Kotlin mobile | Screen/navigation constructs and network clients | Research before promising coverage |
| Rust / Node backend | Framework-appropriate API routes, handlers, background workers | Incremental adapters |

For other languages, provide **generic file + symbol exploration** if syntax support exists, or a transparent unsupported/partial-analysis state. Avoid hardcoded frontend/backend classifications based only on file extensions. Language-specific semantic parsing is preferred when available; generic syntax parsing alone may not fully resolve dynamic calls or dependency injection.

### 7.4 Mixed codebase requirements

- Analyze multiple languages in the **same repository**, for example TS/React + C#/ASP.NET + SQL migrations.
- Detect multiple apps and packages in a monorepo; allow selecting active app/project scope.
- Respect source roots, package aliases, import maps, framework conventions and generated-code exclusions.
- Keep language names and framework badges in inspectors, not as distracting permanent map labels.
- Index shared libraries and external boundaries; do not duplicate all their nodes for every screen or route.

## 8. Canonical model and evidence

Minimum node kinds:

`workspace`, `project`, `package`, `screen`, `component`, `symbol`, `api_client_call`, `http_endpoint`, `graphql_operation`, `rpc_method`, `event_handler`, `job`, `service`, `data_access`, `external_system`, `source_file`.

Minimum edge kinds:

`contains`, `renders`, `imports`, `calls`, `triggers`, `requests`, `handles`, `reads`, `writes`, `returns`, `publishes`, `consumes`, `depends_on`.

Each entity must have a stable ID, project scope, language/framework (if known), display name, source locations, analysis version and optional classification confidence.

Each edge must carry provenance and be classified:

- **Verified (static):** source-backed import/call/registration/contract relationship, within known static-analysis limits.
- **Inferred:** heuristic/AI suggestion; visibly marked and never treated as fact.
- **Observed:** confirmed by optional runtime traces or instrumentation, with environment and capture metadata.

**Absence of an edge means “not discovered,” not “does not exist.”** No invented connections, method names or source lines.

## 9. User navigation and interaction

### Project opening

1. Detect repository language/framework/app structure and scan supported entry points.
2. Show analysis coverage: discovered languages, detected apps, supported/unsupported features, scan state and unresolved dependencies.
3. Choose the root lens based on actual project type, not a fixed assumption.
4. Keep global search and file-tree fallback.

### Select screen

Show screen purpose (grounded or labeled AI-generated), rendered components, actions, APIs, hooks/state, files. Click an API to open the matched endpoint or an explicit unresolved boundary.

### Select API

Show method/path/contract, handler, middleware, services, data/integrations, known callers, source. Click a service/function to inspect exact code.

### Select relationship / trace

Only highlight selected route through the graph. Allow stepping forward/backward and inspecting each node. Do not illuminate every edge by default.

### Deep code inspect

Offer original source with line references, cross-language symbol and file navigation, callers/callees and an explicit uncertainty indicator.

### 3D performance and accessibility

- Limit primary visible artifacts in scene and group long catalogs; use list/filters for full access.
- Use reusable GLB archetypes, instances and level-of-detail where appropriate.
- Avoid universal animations and permanent labels. Use hover, focus and keyboard accessible equivalents.
- Provide reduced-motion and non-3D list mode; never make code inspection depend on GPU quality.

## 10. Chain SDK integration and capability requests

- Lazify implements indexing, parser/adapters, canonical graph, exploration UI and MCP tools as application features.
- Use Chain SDK for native capabilities exposed by its **verified actual contracts**; inspect the working repository before assuming exact API names or coverage.
- If the analyzer needs missing filesystem traversal, file watching, bounded process execution, project indexing storage or source opening, **request the smallest reusable Chain capability**, following the established Mneme/Lazify-Chain workflow.
- Do not bypass Chain abstractions via ad-hoc runtime imports simply to ship the feature.
- Index code read-only by default, confine access to approved project roots, exclude secrets/binaries/generated folders by policy, and avoid executing untrusted repository scripts.
- Do not send entire source trees to external AI automatically. AI explanations are optional and must identify source evidence and uncertainty.

## 11. Implementation roadmap — narrow vertical slices

### Phase 0 — Audit existing Lazify and Chain SDK
- Inspect working branch, feature flags, existing Code Atlas graph/rendering, available Chain capabilities.
- Record what is reusable and what is legacy; avoid modifying unrelated workflows.
- Produce a short coverage matrix before implementing adapters.

### Phase 1 — Dual-lens 3D proof of concept
- Reuse current dark Lazify shell and isometric models.
- Show **Screens** and **APIs & Entry Points** as first-class selectable lenses.
- Build one screen foundation, one standalone backend route foundation, and one partial/full journey from **clearly labeled fictional data**.
- Verify selection, back navigation, inspector, list fallback and readable labels.

### Phase 2 — First real frontend + backend adapters
- TypeScript/React (or Next.js) screen discovery, rendered component edges, handlers and API calls.
- C#/ASP.NET Core route/controller/service discovery, including attribute routes and Minimal APIs within a stated scope.
- Persist canonical graph and source evidence.

### Phase 3 — End-to-end linking
- Match actual client calls to server routes when both codebases are connected.
- Display verified/inferred/unresolved status.
- Trace UI action to backend handler/service, and show the response path only when evidence supports it.

### Phase 4 — Multi-language expansion
- Add Python (Django/DRF/FastAPI) next, based on real sample projects.
- Add Java/Kotlin, Go, PHP and mobile adapters based on user need; document each adapter's exact coverage.
- Support monorepo and explicitly linked-repository scopes.

### Phase 5 — Incremental analysis and quality
- Watch changed files, re-index impacted nodes and paths, preserve stable IDs and saved selections.
- Benchmark large repositories and degraded/unsupported syntax cases.
- Add optional AI source-backed explanation and MCP query interfaces, only after accurate graph primitives work.

## 12. Acceptance tests

The agent must demonstrate using **real, inspected code** (not synthetic names except in demo fixtures):

1. A React/Next.js project: discover real screens, components and outgoing API client calls.
2. A backend-only ASP.NET Core project: show the APIs root with real routes, handlers and services **without any fake screens**.
3. A mixed TS + C# workspace: show both lenses; connect at least one verifiable frontend request to a matching backend endpoint and identify unresolved calls honestly.
4. A Python backend sample: detect at least framework entry points and handler source with documented adapter coverage.
5. A project with neither UI nor HTTP routes: display legitimate jobs/commands/exports or clear partial-support message.
6. An endpoint with no frontend caller: still accessible and documented from the API lens.
7. An environment-variable endpoint or dynamic dispatch: display `Unresolved / Inferred`, never a fabricated verified edge.
8. A large API catalog or screen collection: remains navigable using grouping/search without rendering hundreds of permanent objects.
9. Any selected node/edge: opens an actual source path and line, or explicitly states missing evidence.
10. The old Lazify app workflows continue to work; no unauthorized native API shortcuts bypass Chain SDK.

## 13. Agent implementation instruction

**Do not implement “screens-first” as “frontend-only.”** Treat the entire workspace—frontend, backend APIs, service logic, background processing, data, integration boundaries, shared packages and multiple languages—as the analysis scope. Screens are only the most useful **default frontend entry point**. Backend routes and other executable entry points are equal citizens of the blueprint.

Implement one accurate vertical slice per ecosystem before adding new 3D ornamentation. The project’s usefulness is measured by how quickly a developer can explain a real screen, API or behavior with source-backed evidence—not by the number of rendered objects.

---

# Phase 0 audit (V2) — 2026-11-01

Facts read from the working tree. Nothing here is implemented yet.

## Coverage matrix

| Area | Reusable | Legacy / conflicts with V2 | Missing |
| --- | --- | --- | --- |
| Scanner (`lib/scan-project.ts`, `project-graph.ts`) | Folder listing with ignore rules (`.gitignore` names, skipped folders), size caps, `.env` mapped by name only, unresolved-import reporting | JS/TS/Vue/Svelte only. Regex extraction (`EXPORT_PATTERN`, import `from "x"`). District role chosen from folder-name lists (`routes`, `screens`, …), which §2 says are hints, not truth | Manifest and framework detection, project/app shape, screen and route discovery, API client calls, handlers, C#/Python adapters, "Unclassified" state |
| Graph (`lib/atlas-graph.ts`) | Stable ids, `Confidence` = verified/inferred/observed, `evidence` on edges, `AtlasJourney` | Node kinds are file-system shaped (`directory\|file\|module\|class\|function\|route\|type\|external`) | §8 kinds: `screen`, `component`, `api_client_call`, `http_endpoint`, `graphql_operation`, `rpc_method`, `event_handler`, `job`, `service`, `data_access`, `external_system`, `workspace`, `project`. Edges: `renders`, `triggers`, `requests`, `handles`, `returns`, `publishes`, `consumes`, `depends_on`. Per-node language/framework, project scope, analysis version, confidence |
| Navigation / 3D (`atlas-navigation.ts`, `blueprint-model.ts`, `components/world/*`) | Dark shell, GLB archetypes, list-view fallback, reduced motion, search, evidence dock | Root → folder → file is folders-first (pivot doc), which V2 supersedes as the root experience | Lens switch (Screens / APIs & Entry Points / Journeys) persisted per project; screen and endpoint foundations; trace stepping |
| MCP (`atlas-mcp.ts`, `atlas-agent-tools.ts`) | Token-per-session read tools, labelled agent writes | Tool results describe district/file shapes | New node kinds need new tool output and test updates in `atlas-mcp.test.ts` |
| Chain capabilities | `desktop.folders`: recursive `list` with `skipFolders`, `readText` with `maxBytes`, `stat`, `watch`; `desktop.agentServer`; process runner (used by the formatter) | — | No request needed for Phase 2 reads. Confirm a bounded process run when the AST helper is chosen |
| Tests (`tests/features/code-atlas/`) | Graph, model, MCP, file-structure, smoke tests | Fixtures are the fictional harbor-quotes sample and lazify-chain itself | Real fixtures: Next/React app, ASP.NET Core API, Django/FastAPI sample, mixed TS + C# workspace |

## Parser decision

Regex can't give *verified* edges for JSX `<Route element={<X/>}>`, template-literal fetch URLs, or C# controller-prefix + attribute-route composition. Rule: a regex-only hit is **inferred**, never verified.

- **TS/JS adapter (built, Step 2a):** the TypeScript compiler API in syntax-only mode, in a Web Worker, fed the file text the scan already read through Chain. An earlier plan ran it under the user's Node through the `node/` + process-runner pattern the formatter uses; that was dropped because a project's sources can't travel through argv, a Node helper would read files outside Chain's read path and skip its secret rules, and Code Atlas would then need Node installed.
- **C# (built, Step 4a):** Tree-sitter through `@vscode/tree-sitter-wasm` 0.3.1, in the same worker, loaded only for C# projects. It also carries Python, Java, Go, PHP and Rust grammars for later adapters.

## Authority

`src/features/code-atlas/AGENTS.md` now points presentation and navigation at this document. The pivot doc's visual, security, evidence and Chain rules stay in force.
