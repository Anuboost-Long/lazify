# Project creation from a stack's own CLI

Source: the user wants to create a project from the init CLI of any stack
(Next.js, React/Vite, Expo, Python, .NET) and pick packages to preinstall,
**beside** the existing Lazify starters, not replacing them (16 November
2026). Builds on ticket `docs/rewrite/tickets/025-project-creation.md`.

## Decision

- The CLI route sits **beside** the starters. A stack that has a starter
  offers both; the starters and their golden fixtures stay untouched, so no
  parity-matrix change.
- A stack is **data**: a descriptor in `templates/*.json`. Adding a stack
  is a new file, not a new pipeline.

## What already exists

- CLI tier in `prepareProject` (`src/shared/lib/scaffolding/workflow/prepare.ts`):
  runs `createCommands` with the name in the `{{projectName}}` slot, then
  the `createOptions` flags, in a staging folder. Vite React and bare
  React Native use it today.
- `createOptions` (a per-flag on/off list) rendered in the Init setup step.
- `postInstallDependencies` and a fixed `packageManifest` applied in
  `finalizeProject` (`workflow/finalize.ts`).
- `installPackagesWithAutoFix` (`workflow/installers.ts`), npm search
  (`searchNpmPackages`), `choosePackageManager`.
- `execFile` / `CommandRunner` for running any CLI.

## What changes

1. **Route choice.** `prepareProject` currently takes the starter whenever
   `template.starter` exists. It must follow a new `payload.route`
   (`"starter" | "cli"`, default `"starter"` when the stack has one). The
   Init setup step shows the switch only for stacks that have both.
2. **New stacks** as descriptors: `python` and `dotnet`. Both are CLI-only
   (no starter). Descriptor additions needed beyond today's shape:
   - `createCommands` keyed by more binaries than `npm`/`npx`: `uv`,
     `python3`, `dotnet`. `CommandBinary` in `environment/scanner.ts` and
     `resolveTemplateCommand` (`workflow/paths.ts`) widen to match.
   - `packageManager` kind per stack (`npm`-family, `pip`/`uv`, `nuget`),
     with its own install and add-package argv.
   - Where the CLI creates the project: `dotnet new` and `uv init` take the
     target folder/name differently from `create-vite`.
3. **Package preinstall step.** A new step between "options" and "create":
   search and pick packages (JS from npm today; PyPI and NuGet are new).
   The chosen list rides on `CreateProjectPayload.packages` and is
   installed in `finalizeProject` after the fixed manifest, through the
   stack's package manager. The fixed `packageManifest` stays for stacks
   that have one.
4. **Register in the workspace.** After finalize, the new project is added
   to the synced workspace projects and opened. The exploration found no
   such step today; confirm in `use-workspace-projects.ts` before building.
5. **Environment check** (`checkEnvironmentReadiness`) reports a missing
   `dotnet`, `python3` or `uv` for the chosen stack only, with the fix.

## Order of work (one vertical slice at a time)

1. Route switch for Next.js and Expo (`starter` vs `cli`), no new stacks.
2. Package preinstall step for the npm family on Vite React.
3. Register the finished project in the workspace.
4. `python` (uv) stack and PyPI search.
5. `dotnet` stack and NuGet search.

## Acceptance criteria

- A Next.js project created through the `cli` route has the chosen
  options, the chosen packages in `package.json`, and a first commit.
- The starter route still produces output identical to the Electron
  golden fixtures (`CI=true npm test`).
- Each failure names its cause: CLI missing, CLI exited non-zero, package
  install failed (the project is kept and says which package).
- Choosing no packages skips the install step.
- The created project appears in Workspace without pressing "Sync project".
- CLIs run non-interactively: every prompt answered by a flag, never left
  waiting on input.

## Open questions

- Answered: PyPI and NuGet are reachable through `desktop.http`; no SDK
  request was needed.
- Answered: a missing `uv` or `dotnet` is reported with what to install,
  not offered an install.
- Pinning CLI versions (`create-vite@latest` today): keep `@latest`, or
  pin like the starter tags?

## Source

Slice 1 (route switch, shipped 16 November 2026):

- `CreateProjectPayload.route` (`"starter" | "cli"`) in
  `src/shared/lib/scaffolding/workflow/types.ts`; `prepareProject` takes the
  starter only when the stack has one and `route` is not `"cli"`.
- `PreparedProject.route` records which tier produced the tree, so
  `finalizeProject` finishes the same way, not by `template.starter`.
- Init setup form: a Starter / CLI choice for stacks with a starter
  (`WorkflowForm.tsx`, `createRouteAtom`). The scaffold-option toggles show
  only for the CLI route, since a starter ignores them.
- Golden creation fixtures unchanged and passing.

Slice 2 (packages picked in the setup form are installed, 16 November 2026):

- The npm picker (`PackageSearchPicker`) already sat on the setup form, but
  `createProject` never sent its selection, so the chosen packages were
  dropped. `CreateProjectPayload.packages` now carries them.
- `finalizeProject` installs them through `installChosenPackages`
  (`workflow/finalize.ts`): CLI route after the stack's manifest packages,
  starter route after its own install and before the first commit. A failure
  names the packages and keeps the staged project, like the other install
  failures.
- Tests: `tests/shared/lib/scaffolding/creation-route.test.ts` (not a golden;
  Electron never had this behaviour).
- Still npm-family only. The package manager comes from
  `choosePackageManager`.

Slice 3 (created project joins the workspace, 16 November 2026):

- `createProject` in `use-lazify-store.ts` calls
  `syncWorkspaceProject(result.projectPath)` after a successful creation, so
  the project is in Workspace and Recent without "Sync project". A failed
  sync is swallowed: the project exists, and Workspace's own sync can still
  add it. The "Project created" message is kept, not replaced by the sync's.
- Not done: opening the project, or an "Open project" action on the
  progress screen.

Slice 4 (Python with uv, 17 November 2026):

- `templates/python-uv.json`, `projectType: "python"`. `isPythonStack`
  (`harmonizer.ts`) lets `create.ts` and `prepareProject` skip the Node
  environment check; `requireUv` (`workflow/prepare.ts`) checks `uv` instead.
  `ensureCommandAvailable` lets `uv` through for the same reason.
- Create runs `uv init <name>` in staging. Finish (`finalizePythonProject`,
  `workflow/finalize.ts`) runs `uv add --no-sync <packages>` when packages
  were picked, then the first commit. No `uv sync`: a virtual environment
  moved out of staging would point at the old path, so `.venv` appears on
  the first `uv run`.
- PyPI has no search API, so `searchPypiPackages`
  (`shared/lib/scaffolding/pypi-registry.ts`) matches a package of exactly
  the typed name through `pypi.org/pypi/<name>/json`. The setup form's
  picker takes a `registry` and hides the template-packages panel for Python.
- The two npm-only lines in the shared picker (minimum characters,
  searching) became registry-neutral.
- Tests: Python cases in `creation-route.test.ts`, `pypi-registry.test.ts`.

Not verified: `uv` is not installed on the machine this was built on, so
`uv init` and `uv add --no-sync` have only run against the fake runner.
Assumed: `uv init` initialises its own git repository and `.gitignore`, so
`initializeRepository`'s `git init` is a harmless re-init.

`checkEnvironmentReadiness` (`InitProjectFlowRoute`) still scans for Node,
but it only sets a status message. Nothing in the Init screens reads it, and
`createProject` clears it when it starts, so a machine with Python or .NET but
no Node can create a project. The progress page's environment line still
shows Node, npm and yarn versions (`missing` when absent), whatever the stack.

Slice 5 (.NET with NuGet, 17 November 2026):

- `templates/dotnet.json`: `dotnet-console` and `dotnet-webapi`, both
  `projectType: "dotnet"`. Create runs `dotnet new <template> --no-restore
  -o <name>` in staging.
- Python and .NET share one path, as "tool stacks" (`isToolStack` in
  `harmonizer.ts`). `requireTool` (`workflow/prepare.ts`) checks `uv` or
  `dotnet`; `TOOL_STACK_STEPS` (`workflow/finalize.ts`) holds each stack's
  setup and add-package commands. .NET runs `dotnet new gitignore`, then one
  `dotnet add package <id>` per package. It restores, which pins the
  version (`--no-restore` writes `Version="*"`); the restored `obj/` still
  builds after the move out of staging (checked with .NET SDK 8.0.130).
- NuGet has a real search API, so `searchNugetPackages`
  (`shared/lib/scaffolding/nuget-registry.ts`) searches, unlike PyPI.
- The setup form's three registries live in one table,
  `features/init/components/PackageSearchPicker/registries.ts`.
- Tests: .NET cases in `creation-route.test.ts`, `nuget-registry.test.ts`.

Checked for real (18 November 2026, .NET SDK 8.0.130): `dotnet new console
--no-restore -o <name>`, `dotnet new gitignore`, `dotnet add package <id>`,
and `dotnet build` after moving the restored project. NuGet search and the
PyPI lookup were checked against the live endpoints with `curl`, not yet
from inside the app. `uv` was not installed, so `uv init` and
`uv add --no-sync` have only run against the fake runner.

## Chain capability

None needed. PyPI is reachable through `desktop.http` as npm is, so slice 4 needed no request. NuGet's search service is reachable the same way, so slice 5 needed none either.
