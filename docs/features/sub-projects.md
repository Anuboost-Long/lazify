# Sub-project scripts

Source: the user asked how a project holding several sub-projects (a monorepo
with `web/` and `api/`, say) should handle their commands (10 November 2026).
Builds on the .NET and Django runners.

## Behaviour

- A folder is a **sub-project** when it directly holds a `package.json`, a
  `.csproj`/`.sln`, or a Django `manage.py`. The repo root counts too.
- Sub-projects are searched breadth-first to two folders deep. A folder that is
  itself a sub-project is not searched further (the root always is), and dot folders,
  `node_modules`, `venv`, `env`, `site-packages`, `dist`, `build` are skipped.
- **One sub-project:** nothing changes. Script names stay `dev`, `dotnet:run`,
  `django:runserver`, and run from the project folder.
- **Two or more:** every script is keyed `<relative folder>::<name>`
  (`apps/web::dev`, `services/api::dotnet:run`). The root's own scripts stay
  unprefixed. The Scripts pane shows one tab per
  folder (`.` for the root) and lists only the selected app's commands; an app
  with a run in flight shows a pulsing dot on its tab. The terminal tabs below
  stay shared. With a single app there is no tab strip.
- A prefixed script runs from its own folder: the package manager, dev-port
  injection, .NET target and Python/venv are all resolved there, not at the
  repo root.
- Each run records the repo root as its project, so the pane finds it again
  after a reload even though its working directory is the sub-project.
- Every place that lists scripts splits by app, not just the Scripts pane: the
  Live Monitor "Choose a script" step shows the same app tabs (while searching
  it lists matches across all apps, each labelled with its folder), and the
  agents' Run menu has a header per app. A prefixed run is labelled
  `dev (apps/web)` rather than with the raw key.
- The prefixed key is the script's identity everywhere: tabs, persisted tab
  layout, the agents' runnable script, monitor sources.
- The agents' runnable script is still the first of `dev`, `start`, `serve`,
  `django:runserver` that exists, matched on the bare name; among folders with
  the same name it is the first listed (root, then the shallowest).

## Source

- `src/shared/lib/environment/sub-projects.ts` — discovery, key building and
  splitting
- wired in `src/platform/scripts.ts` (`listScripts`, `launchScript`,
  `restartScript`); `startPty` takes `projectPath` (`src/platform/terminal.ts`)
- app tabs in `src/shared/ui/ScriptAppTabs.tsx`, used by `ScriptsPane.tsx` and
  the monitor's `SetupScriptChoices.tsx`; `RunScriptPicker.tsx` groups its menu
  with `groupScriptsByApp`
- tests: `tests/shared/lib/environment/sub-projects.test.ts`,
  `tests/platform/scripts.test.ts`

## Not covered

- Workspace-level commands (`pnpm -r dev`, `turbo run build`) and "run all".
- Sub-projects deeper than two folders.
- Port clashes between sub-projects beyond what each runner already does for
  its own run.
- Letting the user pick which sub-project the agents' runnable script comes from.
No Chain capability was needed.
