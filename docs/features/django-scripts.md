# Django scripts

Source: the user asked for Lazify to start a Django dev server, which has no
`package.json` scripts (8 November 2026). Follows the .NET precedent
(`src/shared/lib/environment/dotnet-runner.ts`).

## Behaviour

- A folder holding a `manage.py` that mentions `DJANGO_SETTINGS_MODULE`
  gets `django:*` entries in the Scripts pane: `runserver`, `migrate`,
  `makemigrations`, `showmigrations`, `test`, `shell`, `createsuperuser`,
  `collectstatic`, `check`, plus `pytest` when `pytest.ini`, `conftest.py`
  or a pyproject mention of pytest exists. They sit beside any real
  `package.json` scripts.
- `manage.py` is searched breadth-first to two folders deep (shallowest
  wins), skipping dot folders, `node_modules`, `venv`, `env`,
  `site-packages`, `dist`, `build`.
- Runs from the `manage.py` folder, with `PYTHONUNBUFFERED=1`.
- Python is chosen in this order, looking in the `manage.py` folder then the
  repo root: a local venv (`.venv`, `venv`, `env`, `.env`; `bin/python` or
  Windows `Scripts/python.exe`, by absolute path) → `uv run` → `poetry run`
  → `pdm run` → `pipenv run` (lock file or pyproject table) → `python3`
  (`python` on Windows).
- `runserver` steps up from 8000 to the next free port when 8000 is taken.
  Restart waits for 8000 to be released first.
- `django:runserver` is a candidate for the agents' runnable script, after
  `dev`/`start`/`serve`.

## Source

- `src/shared/lib/environment/django-runner.ts`
- wired in `src/platform/scripts.ts` (`listScripts`, `launchScript`,
  `restartScript`); the port-wait loop now lives in `dev-port.ts`
  (`waitForPortsFree`) and the .NET runner uses it too.
- tests: `tests/shared/lib/environment/django-runner.test.ts`

## Not covered

- `conda`/`pyenv` environments not stored inside the project.
- Docker-based Django (`docker compose up`).
- A non-default `runserver` address or port set in the project's own
  tooling (a Makefile, say).
No Chain capability was needed.
