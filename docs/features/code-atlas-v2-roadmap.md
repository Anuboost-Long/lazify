# Code Atlas V2 — Roadmap

Spec: `code-atlas-full-stack-blueprint.md` (with its Phase 0 audit). This file is the build order. Status is updated as each step lands; each step's section says what was built and checked.

## Goal

Code Atlas analyzes a project and explains it: what screens users see, what APIs and jobs the backend exposes, and how a user action travels between them, with a source path and line behind every claim. It is not a file browser.

## Test projects (read-only, outside this repo)

| Project | Path | What it is | Used for |
| --- | --- | --- | --- |
| rent-trace `admin` | `/Users/anuboost/Work/rent-trace/admin` | Next.js 16, React 19; a scaffold (1 page) | Detection only |
| rent-trace `mobile` | `/Users/anuboost/Work/rent-trace/mobile` | Expo, React Native; a scaffold (2 screens) | Detection only |
| Admin_Portal | `/Users/anuboost/Work/Admin_Portal` | Next.js 16 + axios, ~190 screens | TS/React adapter, API calls |
| Infinity_MobileApp | `/Users/anuboost/Work/Infinity_MobileApp` | Expo Router + axios, ~59 screens | TS/React adapter, API calls |
| rent-trace `back-end` | `/Users/anuboost/Work/rent-trace/back-end` | Django 5.2, DRF | Python adapter |
| Portal_MobileApp_API | `/Users/anuboost/Work/Portal_MobileApp_API` | ASP.NET Core, .NET 8, ~1,650 `.cs` files, has `CronJob/` | C# adapter, API-only lens, jobs |
| lazify-chain, `website/` | this repo | React `HashRouter`; Next.js site | Early TS/React fixtures |

Rules for outside projects: read only; never read `.env*`, `*.key`, `*.pem` or other secret files (map by name); skip generated folders.

## Rules that apply to every step

- One ecosystem slice at a time, each with an exit gate checked on a real project.
- A regex-only hit is **inferred**, never verified. Never emit a screen, endpoint or call without a source path and line.
- Absence of an edge means "not discovered".
- Native work goes through `@chain/sdk` only (`src/platform/`). No Chain request is expected for reads.
- New user-facing strings need en, cn and kh entries.
- Don't commit unless asked. The `code-atlas` tree is still untracked.

## Step 1 — Graph model and project detection

Deliverables
- Extend `lib/atlas-graph.ts` with the spec §8 node and edge kinds, plus per-node project scope, language, framework and analysis version. Keep existing kinds working.
- Project and shape detection from manifests (`package.json`, `*.csproj`, `pyproject.toml`, `manage.py`): list apps, language, framework, entry points. Output "Unclassified / Explore source" with the missing evidence when unsure.
- Coverage summary: languages found, apps detected, what is supported, what is not.

Gate: `rent-trace` shows 3 apps (admin, mobile, back-end) and `Portal_MobileApp_API` shows 1 API, each with the right framework; an unknown folder shows Unclassified.

## Step 2 — TypeScript/React adapter

Parser: the TypeScript compiler API in syntax-only mode (`ts.createSourceFile`, no type checker), in a Web Worker, fed the text the scan already read through Chain. This replaces the earlier idea of a Node helper under `node/`: a project's sources can't travel through argv, and a Node helper would read files outside Chain's read path and skip its secret rules.

### 2a — Screens, components, renders (done 2026-11-01)

- Screens by file convention: Next.js app router and pages router, Expo Router (layouts and special files skipped, platform variants collapsed). Next `route.ts` and `pages/api` become `http_endpoint` nodes.
- Screens from React Router `<Route>` elements. Paths come from a literal or a constant reached through imports (including `.slice(n)`); a computed path is listed as "Unresolved path", marked inferred.
- `renders` edges only where a JSX tag resolves to a component in the project, through tsconfig `paths`, `baseUrl`, barrel files and re-exports. Each edge carries the file and line of the JSX.
- Output is `graph.records` (nodes and edges), separate from `graph.nodes` until Step 3. Analyzed projects report `analysis: "screens"`.

Checked on real projects (counts are what the analyzer reported; one screen's three edges were compared with its source by hand):
- `Admin_Portal` (Next.js): 190 screens, 7 route handlers.
- `Infinity_MobileApp` (Expo Router): 59 screens.
- lazify-chain: 20 React Router screens (redirects such as `<Navigate>` are not counted), none unresolved; `lazy(() => import(...))` routes are followed to the component they load. `website/`: 7 Next.js screens.
- Screens with at least one `renders` edge: `Admin_Portal` 174 of 190, `Infinity_MobileApp` 55 of 59, lazify-chain 19 of 20, `website/` 7 of 7. The rest render only external components or nothing.
- `rent-trace` `admin` and `mobile` are scaffolds (1 and 2 screens).

Limits: Expo `+api` files and Next/Expo layouts are not screens. `createBrowserRouter` route objects, lazy-loaded route elements and `element={<Guard><Page/></Guard>}` wrappers are not read; a route that wraps its element that way gets a screen but no `renders` edge. Vue and Svelte files are not parsed.

### 2b — API calls and actions (done 2026-11-01)

- A **shared client** is any project function whose own `fetch`/axios call takes its URL from one of its parameters (destructured `{ url, method }` included), and so is any function that passes its own URL parameter on to a client (a hook such as `useInfiniteScroll({ endpoint })`). It is found by that data flow, never by name. Each call to it is an `api_client_call` node anchored at the call site (the action), not at the `axios.request` line.
- Direct `fetch`, `axios(...)`, `axios.get/post/...` and `axios.create()` instances are read where they are made. The method comes from the call (`axios.post`), its options, or the default GET when the options say nothing; otherwise it is unknown.
- URLs are read as ordered parts: literal text, an env variable's name, or a run-time hole. The reader follows constants, object properties (including shorthand members and `Obj[401]`), namespace imports, static class methods and one-expression helpers such as `byEndpoint("Path")` or `byId("Policy/PrintTRV", id)`. The path is kept as written (`Policy/PrintTRV/{id}`); a host from `process.env`, `import.meta.env` or Expo's `EXPO_PUBLIC_*` stays an env name. `.env*` files are never read.
- `requests` goes from the code that calls to the call node; `calls` from a screen, component or function to a project function; `triggers` from a component to the handler on an `onX={...}` prop (inline, declared in the component, or imported). Calls in a handler belong to the handler; every other call in a component belongs to the component. Function and handler `symbol` nodes exist only when they reach a request. `useCallback(fn, deps)` handlers are read as the function they wrap.
- Node ids don't depend on line numbers: `sym:path#name` (members as `#Obj.method`), `handler:path#Owner.name` (`#2`, `#3` for repeats), `call:<owner id>#n`, and an ordinal for unresolved routes. Lines stay in `startLine` and evidence. This changes the ids 2a produced for unresolved routes.
- Output: `request: { method, base, path }` on the node. `ANALYSIS_VERSION` is 2 and analyzed projects report `analysis: "calls"`. Nothing is linked to `http_endpoint` nodes yet (Step 6).

Checked on real projects:

| Project | Calls | Path resolved | Env host | `triggers` edges | Screens reaching a request | Unfollowed calls |
| --- | --- | --- | --- | --- | --- | --- |
| `Admin_Portal` | 423 | 417 | 415 (`NEXT_PUBLIC_BASE_URL`, `HEALTH_API_BASE_URL`) | 163 | 159 of 190 | 147 |
| `Infinity_MobileApp` | 67 | 63 | 63 (`EXPO_PUBLIC_API_URL`) | 25 | 33 of 59 | 108 |
| lazify-chain | 0 (it calls the `globalThis.lazify` bridge, not HTTP) | | | 0 | 0 of 27 | 291 |

Why screens reach no request (sampled on both apps): most `Admin_Portal` ones are placeholder pages (`<div>Page</div>`) or content components that make no call. Most `Infinity_MobileApp` ones read through Supabase RPC (`SupaBase.rpc(...)`), which is not HTTP and is not modelled yet (a future `data_access` / `external_system` slice).

Hand-checked against source: `/inf/booking/motor` reaches all five actions its `page.tsx` awaits, each with its request; `handleGetMotorTariffBYPackage` is `GET Product/Tariff/Motor/GetByPackage` (`tariff_by_package` in `api-config.ts`); `handleFetchApplicationVersion` is `GET ApplicationVersion/Version`.

Limits:
- A URL chosen by a conditional (`cond ? A : B`) is listed with an unresolved path; so is one from a generic hook that takes the fetch function as an argument.
- Calls on class instances, `this`, or computed members can't be followed; the count is kept on each project as `unfollowedCalls` (coverage data for Step 3, not a scan warning).
- A wrapper's default method (`method = "GET"`) isn't read, so the method shows as unknown.
- Dynamic `import()` outside `lazy()`, and requests made in route handlers (`route.ts`), aren't traced.

## Step 3 — Lenses and screen foundation (UI)

Deliverables
- Lens switch on the root: **Screens**, **APIs & Entry Points**, **Journeys**; default chosen from the detected project; choice saved per project.
- Screen foundation view: components, actions, hooks/state, API calls, files, with source inspector.
- Grouping and search for large catalogs; list mode for non-3D use. Reuse the existing 3D shell and list view.
- Folders stay as the file-tree fallback, not the root.

Gate: `rent-trace/admin` opens in Screens; selecting a screen answers "what does this screen do and call?" with source links; list mode works with 3D off.

## Step 4 — C# / ASP.NET Core adapter

Parser: Tree-sitter C# through `@vscode/tree-sitter-wasm` 0.3.1 (MIT, VS Code team), pinned. It is the new runtime dependency: about 0.2 MB runtime plus 5.1 MB C# grammar as separate wasm assets, loaded in the analysis worker only when a C# project is scanned; the main bundle is unchanged. The same package carries Python (0.46 MB), Java, Go, PHP and Rust grammars for later adapters. The app's CSP is `null`, so WebAssembly needs no Chain request.

`Portal_MobileApp_API` registers routes with **attribute routing**: 98 `[ApiController]` files and `app.MapControllers()` in `Program.cs`. There are no minimal APIs.

### 4a — Endpoints, handlers, auth, jobs (done 2026-11-01)

- Routes follow ASP.NET Core's rules: `[Route]` on the class (also inherited from a base controller, and merged across partial classes) combined with each `[HttpX("template")]`; `[controller]` and `[action]` (or `[ActionName]`) tokens; a template starting `/` or `~/` stands alone; a bare `[HttpGet]` answers the class route; a method with only `[Route]` accepts any verb. Only public, non-static methods without `[NonAction]` count. Templates keep their case and constraints (`{id:int}`).
- Each endpoint (`http_endpoint`) carries its handler and auth: `[Authorize]` → required, `[AllowAnonymous]` → anonymous (method over class, including inherited), otherwise "no auth attribute found". A `handles` edge leads to the handler symbol; evidence is the route attribute line and the class `[Route]` line. Endpoints are marked inferred if no `MapControllers()` call is found.
- Background jobs: classes deriving `BackgroundService` or `IHostedService`, with the cron schedules written in them and the `AddHostedService<T>()` registration.
- Scanner: `.cs` is read, `Migrations/`, `*.Designer.cs`, `*.g.cs` and `*ModelSnapshot.cs` are skipped, and the JavaScript import patterns no longer run on C# files. `appsettings*.json` and `.env*` are not read. New analysis level `routes`; `ANALYSIS_VERSION` is 3.
- APIs lens: endpoints grouped by first path segment (skipping `api` and version segments), a Jobs section, and a detail with handler, auth and registration. Backend-only projects open in APIs.

Checked on `Portal_MobileApp_API`: 1,439 `.cs` files in about 0.9 s; **584 endpoints** (GET 262, POST 156, PUT 78, PATCH 47, DELETE 41), which equals the 584 route attributes in the source; 487 require auth, 6 are anonymous, 91 declare nothing; 2 jobs (`CronMain` with schedules `0 0 0 * * *` and `0 0 10 * * *`, and `CustomerSyncWorker`), both registered in `Contexts/ServiceExtention.cs`. Hand-check: `GET /Discount/Get` → `DiscountController.HandleGetDiscountByRole`, route attribute at `DiscountController.cs:22`, requires auth. `GET /Discount/Profile` is the same path `Admin_Portal` calls, so Step 6 has real matches to make.

Limits: conventional routing (`MapControllerRoute`) and minimal APIs (`MapGet`) are not read; the 91 endpoints with no auth attribute may still be protected by a global policy or middleware, which is not analyzed.

### 4b — Services, data and call chains (done 2026-11-02)

- **Typed receivers only.** A call is followed when its receiver has a known type: a field, property, constructor or method parameter, a local with a written type or `new T()`, or a dotted chain of those (`this.` removed). `Type.Method()` on a project class is a static call, which is how the helper classes in `Functions/` are reached. A bare `Method()` resolves in the same class and its project base classes. Calls on anything else (lambda parameters, `var x = await …`, results of other calls) are not followed.
- **Interfaces.** `AddScoped/AddTransient/AddSingleton<I, T>()` is read as a registration; a call on `I` resolves to `T` as verified, with the registration line in the edge note. With no registration, a single class that lists `I` as a base is taken as **inferred**; two or more candidates are left out.
- **Overloads** are picked by argument count against required and total parameters; an unresolved tie is inferred (up to 3) or left out. Method ids are numbered once in source order, so they don't change when a method is referenced.
- **Classes that share a name** are not joined unless both are `partial`; a call to an ambiguous name is left out.
- **Data.** Every `DbSet<T>` property of a class with `DbContext` in its lineage becomes a `data_access` node when a typed `context.Set` access or `Set<T>()` reaches it. A call on the set that is `Add*`, `Update*`, `Remove*`, `Attach` or `Execute*` gives a `writes` edge; any other use gives `reads`. Limit: a load, mutate and `SaveChanges` edit shows as a read.
- **Counting.** `unfollowedCalls` counts calls whose name matches a project method but whose receiver couldn't be typed or placed. It is an upper bound: common names (`Add`, `Get`) inflate it.
- **UI.** The endpoint detail has "What it goes on to do": the chain as an indented list, each hop with the line that makes the call or access, a reads/writes tag on data, and an inferred mark. C# projects are now analysis level `calls`; `ANALYSIS_VERSION` is 4.

Checked on `Portal_MobileApp_API` (1,438 files, about 1.2 s): 584 endpoints, 2,558 symbols, 140 data nodes (of 144 `DbSet`s), 4,567 `calls` edges (76 inferred, 211 through a registration), 949 `reads`, 184 `writes`, 888 unfollowed; no duplicate ids; 570 of 584 endpoints reach at least one `DbSet`. 17 class names are shared by two or more classes. **Gate met:** `GET /Discount/Get` → `DiscountController.HandleGetDiscountByRole` (`DiscountController.cs:22`) → `DiscountService.HandleRoleDiscount` (called at `DiscountController.cs:31`) → `FuncGetRoleDiscount.HandleGetPaginatedRoleDiscount` (`DiscountService.cs:20`) → reads `Role_Discounts` (`FuncGetRoleDiscount.cs:27`, declared `ApplicationDbContext.cs:31`). Hand-checked: `MotorBookingController` → `IAuditLogger` resolves to `AuditLogger` through `ServiceExtention.cs:201`.

Not done: minimal APIs, conventional routing, generic repositories (`IRepository<T>`), calls through delegates or MediatR, raw SQL strings, global auth policies.

### 4c — Minimal APIs, conventional routing, global auth, generic repositories (done 2026-11-02)

- **Minimal APIs.** `MapGet/MapPost/MapPut/MapPatch/MapDelete` calls become endpoints. Prefixes come from `MapGroup(...)` written in the same expression or kept in a variable (`var api = app.MapGroup("/api")`, nested groups included). `.RequireAuthorization()` / `.AllowAnonymous()` on the route or its group set auth (the route's own wins). A lambda handler is read as a method of its own, named after its file, so its injected parameters (`(AppDbContext db) => ...`) type the calls inside and the walk reaches the data. A method-group handler (`OrderHandlers.Create`) is tied to the project method when exactly one matches; otherwise the endpoint is kept, marked inferred, with "couldn't be tied to project code". A route added to a `RouteGroupBuilder` parameter is inferred, noting that the group's prefix comes from the caller.
- **Conventional routing.** `MapControllerRoute(name, pattern)` and `MapDefaultControllerRoute()`: a controller with no `[ApiController]` or class `[Route]`, and an action with no route attribute, answers each pattern under `ANY` (`/Home/Index/{id}`; defaults and `?` dropped). Actions with a route attribute stay attribute-routed. With no `MapControllerRoute` or `MapDefaultControllerRoute` in the project, such actions produce nothing (no endpoint and no orphan handler).
- **Global auth.** `MapControllers().RequireAuthorization()` or a `FallbackPolicy` assignment makes an action with no `[Authorize]` / `[AllowAnonymous]` "required", and the summary names the line. **Portal_MobileApp_API has neither**: its `AddAuthorization` only defines the named policies `SystemUserOnly` and `CustomerLookupAccess`, so the 91 endpoints with no attribute still read "no auth found", which is the right answer.
- **Generic repositories.** `AddScoped(typeof(IRepository<>), typeof(Repository<>))` is read as a registration. A call on `IRepository<Order>` binds the implementation's first type parameter to `Order` for that walk, so `Set<T>()` and a `DbSet<T>` field reach the `Orders` property. A `DbSet<X>` passed as a parameter or held in a field is followed too.

Checked on `Portal_MobileApp_API` (1,438 files): unchanged endpoints (584; 487 required, 6 anonymous, 91 none), calls and reads; writes 184 → 186. The two new ones are real: `FuncProcessTravelRisk` and `FuncProcessEndorsementTravelRisk` take a `DbSet<TravelQuoteRiskDetail>` parameter and call `AddRangeAsync` / `RemoveRange` on it. The project has no minimal APIs, conventional routes, `FallbackPolicy` or `IRepository<T>` (grep: 0), so those are covered by fixtures only: `tests/features/code-atlas/csharp-forms.test.ts`.

Not done: a repository that binds its parameter through a base class (`OrderRepository : Repository<Order>`), more than one type parameter, `MapGroup` prefixes passed between methods, endpoint filters, `[Authorize(Policy=...)]` evaluation (any policy reads as "required"), `MapFallback`, Razor Pages and SignalR hubs. `ANALYSIS_VERSION` is 7.

### 4d — Services a controller builds itself (done 2026-11-03)

A call is now followed when its receiver names its class in the same expression, not only when the receiver is a typed field, parameter or local: `new OrderService(ctx).Run()` (also with `await`, an object initializer, or in an expression-bodied action), `((OrderService)x).Run()`, and `provider.GetRequiredService<OrderService>().Run()` (also `GetService`, keyed variants and `ActivatorUtilities.CreateInstance<T>`). Other gaps closed on the way: `_svc?.Run()` (null-conditional) calls were dropped; **every call in an expression-bodied method (`=> ...`) was dropped**; and `var s = Factory.Make(new Options())` typed `s` as `Options` because any `new` inside the initializer counted. A local now takes its type from its own initializer only, and `IFoo s = new Foo()` is typed `Foo`, the class actually built. An interface or locator type still resolves through its DI registration or single implementer, as before.

Checked: `csharp-forms.test.ts` (each form above, and the `Options` case). `Portal_MobileApp_API` uses dependency injection throughout and none of these forms, so its numbers are unchanged (584 endpoints, 4,567 calls, 949 reads, 186 writes): this is fixture-only until a project that builds its services by hand is scanned. `ANALYSIS_VERSION` is 9.

Not done: `x as Foo` casts, a service returned by a factory method (`Factory.Create().Run()`), reflection (`Activator.CreateInstance`, `Type.GetType`), `new()` assigned to an already-declared variable, and a class chosen by a condition.

## Step 5 — Python adapter (Django / DRF)

Parser: Tree-sitter Python from the same pinned `@vscode/tree-sitter-wasm` package (0.46 MB, loaded only when a Python project is scanned).

### 5a — URL configuration, views, auth (done 2026-11-02)

- **Read the way Django reads it.** The root is `ROOT_URLCONF` from the settings module (or the `urls` module beside `settings`). `path()`, `re_path()` and `url()` are followed through `include("app.urls")`, `include(("app.urls", "ns"))`, `include(router.urls)` and `include(module.urlpatterns)`, with prefixes joined into the effective path. Converters (`<int:pk>`) and regex groups (`(?P<pk>…)`) both become `{pk}`. An include loop is cut after 8 levels.
- **Views.** `View.as_view()` gives one endpoint per verb the class (or a project base class) writes (`get`, `post`, `put`, `patch`, `delete`), plus what generic DRF bases add (`ListCreateAPIView`, `RetrieveUpdateDestroyAPIView` …); then the handler is the class. `as_view({"get": "list"})` maps verbs to actions. Function views use the verbs in `@api_view([...])`; without it the route is `ANY`.
- **Routers.** `DefaultRouter`/`SimpleRouter` registrations expand to collection and detail routes for the actions a viewset answers (`ModelViewSet`, `ReadOnlyModelViewSet`, mixins, or methods named `list`, `create`, …), honouring `lookup_field` and `trailing_slash`, plus `@action(detail=…, methods=[…], url_path=…)`.
- **Auth.** `permission_classes` on the view or the nearest project base class, `@permission_classes([...])` on a function, or `permission_classes=` on an `@action`; otherwise the `REST_FRAMEWORK` `DEFAULT_PERMISSION_CLASSES`, noted in the endpoint summary. `AllowAny` or an empty list is anonymous; `IsAuthenticatedOrReadOnly` is anonymous for reads; anything else is required.
- **Installed packages.** A view that comes from a package (`SpectacularAPIView`) is listed as `ANY`, marked inferred, with the package named; its methods are not read.
- **Scanner.** `.py` is read; `migrations/`, `tests/`, `__pycache__`, `test_*.py`, `conftest.py`, `*_test.py` and `site-packages` are skipped. The JavaScript import patterns no longer run on Python. Analysis level `routes`.

Checked on `rent-trace/back-end` (101 files, about 40 ms): **16 endpoints**, the 13 under `/api/auth/` plus the 3 documentation views; every route hand-matched to `accounts/urls.py` and `config/urls.py`, auth hand-matched to `PublicView` (`AllowAny`) versus `APIView` (the `IsAuthenticated` default in `config/settings.py`). That project has no routers, viewsets or function views yet, so those paths are covered by fixture tests only (`tests/features/code-atlas/analyze-python.test.ts`).

Not read:  class-based views from `django.views.generic` beyond their written methods, `path()` with a lambda view, `urlpatterns` built by `+` or comprehensions, `format_suffix_patterns`, DRF's API root view, and a custom `ROOT_URLCONF` set per request.

### 5b — What a view calls, and the models it touches (done 2026-11-02)

- **Names the project defines only.** A call is followed when it is `self.method()` (the class or a project base), `Class.method()`, or a function reached by name through imports, `import module` or a package's re-export (`services.sign_up` where `services/__init__.py` has `from .sign_up import sign_up`). Imports now win over a same-named submodule, as in Python, which is what makes that last case resolve to the function.
- **Models.** `Model.objects...` on a project class deriving from `models.Model` (or `AbstractUser`/`AbstractBaseUser`) becomes a `data_access` node with the class's file and line. The last method decides: `create`, `bulk_create`, `update`, `bulk_update`, `delete` write; `get_or_create` and `update_or_create` do both; everything else (including custom manager methods such as `for_email`) reads. A class-level `queryset = Model.objects.all()` on a view or viewset is a read of that model, with the attribute's line.
- **Not guessed.** Calls on a local, a parameter, a call result (`foo().bar()`) or `instance.save()` have no known type and stay out of the graph. `unfollowedCalls` counts those whose method name matches a project function or method; it is an upper bound because common names inflate it. A local that shadows an imported name is not detected.
- The endpoint detail, Journeys and the `atlas_*` tools read the same `calls`, `reads` and `writes` edges as C#, so they needed no change. Python is now analysis level `calls`; `ANALYSIS_VERSION` is 5, so saved scans are re-made.

Checked on `rent-trace/back-end` (101 files, about 50 ms): 86 nodes, 92 `calls`, 16 `reads`, 10 `writes` edges across 10 models, 10 unfollowed. **Gate met:** `POST /api/auth/sign-in/` → `SignInView.post` → `sign_in_with_password` (`views.py:102`) → `_attempt` (`sign_in_with_password.py:23`) → reads `SignInThrottle` and `UserCredential`, writes `SignInThrottle` (`:31`); → `start_session` → writes `AuthSession` (`sessions.py:37`) and `RefreshToken` (`:55`); → `is_account_usable` → reads `Ban` (`account_rules.py:16`). Each cited line was matched to the source by hand. Router, viewset-queryset and `filter().update()` paths are covered by `tests/features/code-atlas/python-chains.test.ts`.

### 5c — Typed values, serializers, signals, tasks, more URL forms (done 2026-11-02)

- **Typed values.** A name a function binds is typed only when every assignment agrees: `x = Model.objects.get/create/first/last/latest(...)`, `x, _ = Model.objects.get_or_create(...)`, `x = Model(...)`, `x = Service(...)`, or an annotated parameter (`order: Order`). `x.save()` and `x.delete()` on a model are `writes`, `refresh_from_db()` a `reads`, any other method a `calls` edge to the method the class (or a project base) writes. `Service().run()` is followed the same way. A parameter or local that hides an imported name is no longer mistaken for it; it is followed only if typed, else counted as unfollowed.
- **Serializers.** `class Meta: model = X` is read. `serializer_class = S` on a view adds an inferred `references` edge to S's model; `s = S(...)` then `s.save()` is an inferred `writes` (a serializer save creates or updates, which the code doesn't say).
- **Signals and Celery.** `@receiver(signal, sender=Model)` functions are `event_handler` nodes, tied to the model by an inferred `triggers` edge; `@shared_task` / `@app.task` functions are `job` nodes (they appear in the Jobs list), and `task.delay()`, `.apply_async()`, `.apply()`, `.s()`, `.si()` add an inferred `triggers` edge from the caller. Both are followed for what they call and the data they touch. Inferred because Django and Celery decide at run time.
- **URL forms.** `urlpatterns` built with `+`, `+=`, or wrapped in `format_suffix_patterns(...)`; `lambda` views (an inferred `ANY` route, handler "lambda"); DRF's API root for a `DefaultRouter` (an inferred `GET` of the router's prefix, unless `include_root_view=False`); Django's generic views (`TemplateView`, `ListView`, `DetailView`, `RedirectView` answer GET; `CreateView`, `UpdateView`, `DeleteView`, `FormView` GET and POST), whose auth is "required" only when a `LoginRequiredMixin`, `PermissionRequiredMixin` or `UserPassesTestMixin` is a base, otherwise "no auth found" (DRF's defaults don't apply to them).
- `triggers` and `references` edges are part of an endpoint's chain. `ANALYSIS_VERSION` is 6.

Checked on `rent-trace/back-end`: still 16 endpoints and no warnings; writes went from 10 to 12 edges (`token.save()` at `refresh.py:35` is typed through its `RefreshToken.objects` query; `session.save()` right below it correctly is not, since `session = token.session` is an attribute read). That project has no serializers, signals, tasks or `lambda` routes (grep: 0), so those paths are covered by fixtures only: `python-chains-typed.test.ts`, `python-urls-forms.test.ts`.

Not done, and not statically readable: a `ROOT_URLCONF` swapped per request through `request.urlconf`; `instance.save()` on a value that arrives untyped from a caller (the project's 13 other `.save()` calls are of this kind: types would need call-site inference); a serializer class passed as an argument (`_validated(dtos.X, request)`); `Meta.model` on generic views; raw SQL; `post_save.connect(...)` signals; Celery `chain`/`group` composition.

## Step 6 — Cross-layer journeys

### Done 2026-11-02

- **Matching** (`lib/match-calls.ts`, pure). A client `api_client_call` is paired with the `http_endpoint` that has the same method (or `ANY`) and a path that lines up segment for segment, case-insensitive, ignoring query and trailing slash. `{id}`, `{id:int}` and any unknown part of a client path are wildcards. A client path that matches the *tail* of a longer server path (the server has extra leading segments, assumed to be in the base URL) is a `suffix` match. The best fit wins (exact before suffix, then more literal segments); a tie is left unmatched as ambiguous, never guessed. Each match is a `routes_to` edge with the client call site as evidence and a note saying how it was made.
- **Confidence.** `inferred` by default: an env base URL's value is never read, so nothing in the code proves which server it points to. `verified` only when the user confirmed that the calling app talks to that server (a per-project link, kept in `localStorage` as `lazify-code-atlas-links:<root>`, ids are the stable project ids) and the path is an exact match. Suffix matches stay inferred even when confirmed.
- **Lens.** A call's detail has a "Server route" section with the route, its source line, the note and a "Confirm that A calls B" / "Remove confirmation" control. An endpoint's detail lists who calls it ("Called from"), or says no client call matches. Journeys continue past the call: route (inferred), handler, what it calls and the data it reads or writes (up to 15 rows, then a pointer to the route's detail), or end with the reason: the URL is built at run time, no project has server routes, no route has this method and path, or several fit equally.
- **Analyzer.** The shared-client detection now also reads a wrapper whose URL is a base plus its parameter (`fetch(`${BASE}${path}`)`, `BASE + path`) and a method passed as its own positional argument. Real-project counts did not change (Admin_Portal 423 calls, Infinity_MobileApp 67).

Checked on real code. **Admin_Portal → Portal_MobileApp_API: 410 of 423 calls matched** to Portal endpoints, all exact, none needing a prefix; 400 distinct endpoints now have a caller. The 13 left: 6 with a URL built at run time, 5 with no route in Portal (for example `/ErrorEvent/Get`, `/api/chat/attachments`), 2 ambiguous (for example `PATCH AuthToken/Revoke/{id}`). **Infinity_MobileApp → Portal: 63 of 67 matched** (4 with unknown paths). Hand-checked pairs include `POST Application/Create`, `GET Claim/List/Paginated` and `GET MotorModel/{make_id}` ↔ `/MotorModel/{MakeId}`. All are inferred until the user confirms the link.

**Gate, as met.** `rent-trace` `admin` and `mobile` are still starter templates with no HTTP calls, so no call from them can be linked. The Django side is covered by a fixture: a TypeScript client calling `POST /api/auth/sign-in/` and `GET /api/auth/me/` is matched to the Django routes read from `urls.py`, with a source line on both sides (`tests/features/code-atlas/match-calls.test.ts`), plus the Admin_Portal → Portal result above on real code. An endpoint with no caller still opens from the APIs lens and says so.

Not done: automatic detection of which server an app points to (needs the env value, which is never read; the user's confirmation stands in for it), GraphQL and RPC, calls built from a base URL that is itself a function, WebSocket and event links, stepping a journey forward and back with only the chosen path highlighted on the 3D board, and a link between apps that are scanned as separate workspaces.

## Step 7 — Agent tools and incremental analysis

### Done 2026-11-02

- **Agent tools (read-only, same lens model the screens use, `lib/atlas-agent-records.ts`).** Five new MCP tools beside the old ones: `atlas_projects` (apps found, how deeply each was read, counts of screens, endpoints, API calls, jobs), `atlas_screens` and `atlas_endpoints` (searchable lists with the source line of each; endpoints include auth, handler and how many client calls reach them), `atlas_screen` (components, actions, each API call and its journey across the layers) and `atlas_endpoint` (**what happens when it is called**: route, auth, handler, what it goes on to call and the data it reads or writes, each step with `path:line` and verified or inferred, and who calls it). `atlas_find` also searches screens, endpoints, calls and symbols; `atlas_inspect` takes any of their ids and shows what they lead to and what leads to them, with the evidence line. `atlas_overview` lists the projects. An agent reads the links the user confirmed, so it and the user see the same match confidence.
- **Saved scan.** A scan is written to the app's data folder (`code-atlas/<project>-<digest>.json`, never into the project) with a fingerprint of every file it read (path, size, modification time) and the analyzer version. On the next open the saved map shows at once; if the fingerprint still matches nothing is read again; if not, the files are read again behind the visible map ("Updating from the latest files…") and it is replaced when ready. A failed refresh keeps the map. Ids are name-based, so a refresh keeps the selection, the confirmed links and what agents were told.
- **Watching.** `desktop.folders` watch (recursive) triggers a refresh 1.5 s after changes stop, only for changes to a source, manifest or env file outside the skipped folders.
- **Honest limit.** A refresh reads every file again and re-runs the analysis over the whole project; only the fingerprint check and the saved map are incremental. Per-file caching of parse facts would be the next step if a refresh feels slow in the native app.

Benchmark (Node, not the native app, so reading through Chain will cost more): `Portal_MobileApp_API`, 1,438 source files: list 45 ms, read 91 ms, fingerprint 4 ms, folder graph 13 ms, analysis 1.2 s (584 endpoints, 2,558 symbols, 4,567 calls, 140 data nodes), lens model 4 ms, listing endpoints for an agent 6 ms and one endpoint's detail 3 ms. Saved scan 5.2 MB, written in 9 ms and parsed in 7 ms. `Admin_Portal`, 1,692 files: analysis 1.4 s and the existing folder-graph build 1.9 s (the slowest part of any scan), saved scan 9.0 MB.

**Gate:** tested over the real MCP handler (`atlas-mcp-routes.test.ts`): an agent asks `atlas_endpoints`, then `atlas_endpoint`, and gets the handler, the services and the data behind it, each with a source line, plus the client calls that reach it, for a Django route, and the same for a C# controller (controller → service → static helper → `DbSet`).

### 7b — Per-file parse cache and pruning (done 2026-11-02)

- **Parse cache.** `lib/facts-cache.ts` keeps what each file says by itself (TypeScript `FileFacts`, Python `PyFileFacts`, C# `CSharpFileFacts`) keyed by kind and path, valid while the file's length and FNV digest are the same. It lives in the analysis worker, which now stays alive between scans (`run-analysis.ts`; an aborted or failed scan retires its worker, and a scan that starts while another runs gets a fresh worker). What a project makes of those facts (the Python world, the C# class index, TypeScript resolution, call chains, matches) is recomputed every time, since it depends on other files. Cached facts are never changed by the analyzers; the C# partial-class merge used to push into the first part's arrays and now copies them.
- **Proof.** `facts-cache.test.ts` runs each analyzer with and without the cache over repeated runs and requires equal output, and that editing one file reparses exactly one.
- **Measured (Node, analysis only, unchanged project).** `Portal_MobileApp_API` (1,438 files): 1,543 ms cold, **82 ms warm**, 1,494 ms with no cache. `Admin_Portal` (1,690 files): 1,258 ms cold, **704 ms warm** (TypeScript's import resolution and call following still run in full), 1,150 ms with no cache. Cold costs about 5% more than no cache (hashing the text).
- **Not changed.** A refresh still reads every file through Chain and still builds the folder graph (the slowest part, 1.9 s on `Admin_Portal`). Skipping reads of unchanged files would mean keeping their text or facts across app restarts; the saved scan keeps neither.
- **Pruning.** After each save, `scan-cache.ts` deletes saved scans older than 90 days and any beyond the 30 most recently written (never the one just saved, never a non-scan file). A failure to prune is ignored. A project's scan is still written whole each time.

### 7c — New agent sessions get the atlas tools (done 2026-11-03)

- **One server, two users.** The app has a single local server (`desktop.agentServer`), and the agent lint bridge stopped whatever was running before it started, so launching an agent killed a running atlas server and starting the atlas killed the lint bridge. The atlas now answers `/mcp` on the bridge's server (`mountBridgeRoute` in `platform/lint-bridge.ts`, used through `platform/agent-server.ts`), each route doing its own authentication. Stopping the atlas removes its route only.
- **Launch-time injection, no config files written.** `shared/lib/agents/launch-extras.ts` lets a feature add arguments and environment to sessions started afterwards; `platform/agents.ts` applies them before the resume and lint arguments. While the atlas server runs, a new **Claude** session gets `--mcp-config '{"mcpServers":{"lazify-atlas":{"type":"http","url":…,"headers":{"Authorization":"Bearer ${LAZIFY_ATLAS_TOKEN}"}}}}'` and a new **Codex** session gets `-c mcp_servers.lazify-atlas.url="…" -c mcp_servers.lazify-atlas.bearer_token_env_var="LAZIFY_ATLAS_TOKEN"`; the token travels only in the environment variable. The server also accepts the token as a bearer header (the query-string form stays for the copy-paste command).
- **Checked against the real CLIs** (flags read from `claude --help` and `codex mcp add --help`; then a local listener that logs headers): `claude -p … --mcp-config` expanded `${LAZIFY_ATLAS_TOKEN}` and sent `Authorization: Bearer <token>` to `POST /mcp`; `codex exec -c …url=… -c …bearer_token_env_var=…` did the same. Tested without the real app: the shared server serves both routes (`lint-bridge.test.ts`), the extras are built right (`atlas-launch.test.ts`), the bearer header is accepted (`atlas-mcp.test.ts`).
- **Limits.** Only sessions started after the atlas server is on; sessions already open still need the copy-paste command. Gemini, Copilot, Cursor and custom agents get nothing. Not checked: a full session through the app's own terminal launcher (needs the native app).

### 8 — Native-app check (done 2026-11-03)

Run with `chain dev` and driven through `chain inspect` on the real Tauri window, on `Portal_MobileApp_API` (the project the app already had open).

- **Found and fixed: the C# and Python adapters had never run in the app.** The analysis worker threw "Unable to determine script URL": `@vscode/tree-sitter-wasm` reads `document.currentScript` the moment it is imported, and a worker has no `document`. Node tests passed because Node has `__filename`. `tree-sitter-parsers.ts` now imports the package dynamically with a stand-in `document` that exists only during the import. After the fix the worker analyzes C# in the webview.
- **Found and fixed: a failed analysis was saved as a good scan.** The failed result was written under the current analyzer version, matched the unchanged files and was shown on every later open ("Not analyzed"). `analyzeWorkspace` now reports `failed`, and `scanProject` neither saves nor caches such a scan (`analyze-workspace.test.ts`). `ANALYSIS_VERSION` is 8.
- **Result.** After a reload with no saved scan, the lens bar (Screens, APIs & entry points, Journeys, Files) appears with 586 items under APIs (584 endpoints and 2 jobs, the same as the Node run) about 7 s after the reload, page start-up included. Reopening with an unchanged project takes 22-28 ms (the saved scan; nothing is read).
- **Frame rate.** With the Files lens's 3D world drawing on a 2420x1490 canvas, `requestAnimationFrame` ran at 120 fps for 4 s. That is this Mac's display rate with a small scene, not the mid-range laptop the spec asks for.
- **Production bundle.** `npm run build:web` inlines the grammar package into the 3.6 MB analysis worker file. Run in headless Chrome (which also gives workers no `document`), the built worker analyzed a C# input (one endpoint, one handler) and loaded the Python grammar without error, so the fix holds outside the dev server. The Tauri release build itself (`chain build`) was not run.
- **Not checked.** A screenshot (`chain inspect --screenshot` can't capture the hidden window), so nothing was inspected visually; `Admin_Portal` and the Python project (the app had only Portal open, and opening another needs the folder picker); a cold timing with no page start-up in it; the launcher's injected arguments through a real agent terminal.

### 9 — Palette, glow and props on the Screens board (done 2026-11-03)

- **Palette (owner's decision: the spec's).** Services mint `#38ffb0`, API cyan `#42e8ff`, data coral `#ff6f61`, UI violet, controllers blue, domain/core gold `#ffb344`. The five district models were regenerated from `asset/code-atlas/build_assets.py` with those accents (triangle counts unchanged: 3,432 / 3,624 / 3,148 / 3,244 / 4,644), so labels, trims and buildings agree; `DISTRICT_STYLES` and `blueprint/tones.ts` use the same hues. Each model's accent was checked by listing its materials.
- **Glow.** `components/world/Bloom.tsx` draws the Screens board through three's `UnrealBloomPass` (no new dependency), threshold 0.85 so only emissive parts glow, computed at half size. It times its own frames: if the average gap over 45 frames is above 48 ms it removes itself and the board draws plainly for the rest of the visit. Dark theme only.
- **Props.** `blueprint/BoardProps.tsx`: ten survey stakes along the board edge as two instanced meshes (two draw calls) with lit caps that the glow picks up; plain in the light theme.
- **Checked in the native app** on `Admin_Portal` (Screens 190, APIs 430, Journeys 159): in the dark theme about 29 frames a second went through the glow pass for 10+ s without it removing itself; in the light theme it is off by design. No visual check: screenshots can't be taken from the hidden window, so how it looks has not been seen by anyone. The 30 fps floor on a mid-range laptop is not measured.
- **Known difference, unseen.** The glow's output pass tone-maps the whole frame (read in three's `OutputPass`), so the board's printed pattern and the stake caps, which are `toneMapped={false}`, are tone-mapped too while the glow is on. They will look different when the frame-time budget removes the glow mid-visit. Nobody has looked at either state.
- **Fill tones re-picked** so they don't nearly match the new hues: types `#bfd4ff`, effects `#e2e8f0`, hooks `#f472b6`, constants `#cbb98a`. `core`, the default tone, is now gold. Colour is still never the only cue (each kind also has a silhouette and a label).
- **Scope.** The Screens board only, as decided; the superseded city world did not get glow or props.

## Later (not scheduled)

Java/Kotlin, Go, PHP/Laravel, Flutter and Swift adapters; optional AI explanations with cited evidence; runtime traces. Add each only against a real sample project.

## Acceptance checklist (from spec §12)

| # | Test | Project | Step |
| --- | --- | --- | --- |
| 1 | React/Next screens, components, API calls | rent-trace `admin` | 2–3 |
| 2 | Backend-only, no fake screens | Portal_MobileApp_API | 4 |
| 3 | Mixed workspace, one verified link, honest unresolved | rent-trace | 6 |
| 4 | Python entry points and handler source | rent-trace `back-end` | 5 |
| 5 | No UI and no HTTP: jobs, commands, exports | Portal_MobileApp_API `CronJob/` or a library | 4 |
| 6 | Endpoint with no frontend caller | any | 6 |
| 7 | Env-var URL shows Unresolved/Inferred | rent-trace `admin` | 2, 6 |
| 8 | Large catalog stays navigable | Portal_MobileApp_API | 3, 7 |
| 9 | Every node or edge opens a source path and line | all | all |
| 10 | Old Lazify workflows keep working; Chain SDK only | this repo | all |

## Status

| Step | State |
| --- | --- |
| Phase 0 audit | Done (2026-11-01) |
| 1 Graph model and detection | Done (2026-11-01). Detection checked on rent-trace (3 apps) and Portal_MobileApp_API (1 ASP.NET Core API). The coverage summary is data only (`graph.projects`); showing it in the UI comes with Step 3 |
| 2a Screens, components, renders | Done (2026-11-01) |
| 2b API calls and actions | Done (2026-11-01) |
| 3a Lenses and screen foundation (lists) | Done (2026-11-01); native-app scan check pending |
| 3b 3D Screens scene | Done (2026-11-02) |
| 4a C# endpoints, auth, jobs | Done (2026-11-01) |
| 4b C# services and data | Done (2026-11-02) |
| 5a Python endpoints, auth | Done (2026-11-02) |
| 5b Python services and data | Done (2026-11-02) |
| 4c C# minimal APIs, conventional routing, global auth, generic repositories | Done (2026-11-02); fixture-only except two real `DbSet<T>` writes on Portal |
| 5c Python typed values, serializers, signals, Celery, URL forms | Done (2026-11-02); fixture-only except one typed `save()` on rent-trace |
| 6 Cross-layer journeys | Done (2026-11-02) |
| 7 Agent tools, saved scans, watch, benchmark | Done (2026-11-02) |
| 7b Per-file parse cache, scan pruning | Done (2026-11-02) |
| 7c New agent sessions get the atlas tools | Done (2026-11-03); checked against the real CLIs, not through the app's terminal launcher |
| 8 Native-app check | Done (2026-11-03); found and fixed two bugs. No screenshot, no mid-range-laptop benchmark |
| 9 Palette, glow, props (Screens board) | Done (2026-11-03); never seen visually |

### 10 — C# file uses and function flow in the Files lens (done 2026-11-03)

- **File uses.** C# has no per-file imports, so Usage said "No other file imports this one" for every service. `addFileUses` in `analyze-csharp.ts` now adds an `imports` edge from a file to the file declaring a type it holds (field, property, constructor parameter), takes (parameter, typed local), builds (`new T(...)`) or registers (`AddScoped<T>()`); `scan-project.ts` moves them into the folder graph. `ANALYSIS_VERSION` 10. Checked on Portal_MobileApp_API: `TravelBookingService.cs` is used by `TravelBookingController.cs` and `ServiceExtention.cs`.
- **Function flow.** The file panel's Details tab lists the file's functions the analyzer reached and, for the selected one, the calls it goes on to make and the tables it reads or writes (the endpoint chain, rooted at a function). Checked on `HandlePublicPreviewTravelBooking`: 37 steps down to `System_Masters`, `Producers`, `Travel_Destination`, `Risk_Class`, `Promo_Codes` and others, each with its source line.
- **Limits.** Only functions reachable from an endpoint have a flow; a function nothing routes to isn't listed. Reads and writes are per table, not per query. A "what it does" sentence isn't generated: the name, the call line and the table are shown, never invented. Dynamic and unresolved calls are still left out.

### 11 — Hologram flows (done 2026-11-03)

- **Backend flow.** Picking an endpoint in the APIs lens fills the workspace with a 3D hologram (`FlowScene3D`, `HoloNode`, `FlowHologram`): each node is a model on a projector ring, links carry pulses (coral for reads and writes, dashed for inferred), and hover shows the name, `path:line` and provenance. The list and details are hideable floating glass panels (`HoloPanel`); the Files lens panels and HUD float the same way.
- **UI flow.** `lens-model.uiFlow(screenId)` builds a screen's flow: components, functions, API calls, then, when a call matches a server route in the workspace, the route, controller, service and tables. Screens and Journeys use the same hologram. Layers `screen`, `component` and `request` were added to `flow-layout.ts`; a screen with no calls keeps the old board and list.
- **Camera.** `CameraRig` keeps the latest `onViewport` in a ref, so a re-render (such as a hover) can't reconnect the controls and drop a drag.
- **Limits.** A node reached from two calls appears once; the flow stops at 60 nodes; hooks, state and handlers all read as "Function"; the flow isn't centred between the panels. Chinese and Khmer strings are unreviewed. Never looked at in a screenshot, and not run on a workspace holding both a frontend and its backend. Dragging was checked by script only.

### 12 — What a function does, as blocks (done 2026-11-03, C# and TypeScript)

- **Blocks, not lines.** `lib/csharp-blocks.ts` splits a method body into ordered blocks, each one job from a closed list: checks who is calling (`auth`), validates input, rejects bad cases (`guard`), loads, builds the result, saves, calls an outside service, notifies, answers. Neighbouring statements doing the same job become one block with a line range and, when the code names it, a subject (`Loads Producers`). Statements that say nothing are left out, never guessed. `try`/`using`/`lock` are looked through. Stored as `AtlasNode.blocks` on symbols; `ANALYSIS_VERSION` 11.
- **Verified vs inferred.** Syntax and framework names are `verified`: an `if` that returns or throws, `ModelState.IsValid`, `SaveChanges*`, `*Async` EF reads, `HttpClient` methods, `User.Claims`. A name pattern alone (`Get*`, `Insert*`, `Send*`, `db.X.Add`) is `inferred`, drawn faded and marked `?`.
- **Visuals.** On the hologram each function stands beside a stack of slabs, one per block, as thick as the lines it covers and coloured by its job. Hover lists the blocks with their lines; the legend shows the jobs present. Labels are fixed templates plus the subject, in en/cn/kh (cn/kh unreviewed).
- **Checked on Portal_MobileApp_API** (`FuncTravelBooking`, `TravelBookingController`): `HandlePublicPreviewTravelBooking` reads load → validate → build → save → answer with the right lines; `GetActiveProducer` is load `Producers` → guard → answer. A controller that only delegates shows just its answer; an audit log call is not mistaken for a build.
- **Limits.** C# only; TypeScript and Python next. Blocks are per statement of the method's own body, not of the methods it calls (the flow shows those as separate nodes). A `foreach` or `switch` is one statement, classified by what is inside it. A guard is any `if` that exits, so a business rule reads as "rejects bad cases" and not "validates". Subjects come from the receiver chain, so `Context.Producers` gives `Producers` but a variable gives none. Not yet seen in a screenshot.
- **TypeScript (added the same day).** `lib/ts-blocks.ts` reads the function or handler behind each `symbol` the API-call pass emits (`api-calls.ts`; `ANALYSIS_VERSION` 12; shared merging in `lib/body-blocks.ts`). Besides the shared jobs it adds `navigate` (`router.push`, `redirect`, `navigate(`), `update_state` (a `useState`/`useReducer` setter is verified; any other `set*` or `dispatch` is inferred) and `store_local` (`localStorage`, `AsyncStorage`, cookies). A call to the API is a request the analyzer found, or a call to a function that reaches one, so `await handleX({ body })` reads as an API call. `toast`, `message`, `Alert.alert` and popups read as notify. `try` and `catch` bodies are read in order.
- **Checked on Admin_Portal** (564 functions, 538 with blocks): `confirmCancel` reads as rejects (no policy) → builds the body → calls the API → rejects on error → updates the screen; `handleAuthSignIn` as API call → answer. `if (error)` reads as a rejection and not as validation.
- **TypeScript limits.** Components and screens themselves are not read (their body is hooks and markup, shown by the components they render); a render helper that returns JSX is not "answers". A condition that mentions `valid`, `errors`, `permission` or `session` reads as validate or auth but only inferred. Python next.
