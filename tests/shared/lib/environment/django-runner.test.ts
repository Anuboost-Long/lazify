import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDjangoScripts, resolveDjangoLaunch } from "@/shared/lib/environment/django-runner";

import { memoryReader } from "../stack-detection/memory-reader";

const mocks = vi.hoisted(() => ({ busyPorts: new Set<number>() }));

vi.mock("@/platform/exec", () => ({ currentOs: async () => "macos" }));
vi.mock("@/platform/ports", () => ({
	isPortFree: async (port: number) => !mocks.busyPorts.has(port),
}));

const MANAGE = "import os\nos.environ.setdefault('DJANGO_SETTINGS_MODULE', 'app.settings')\n";
const ROOT = "/work/site";

beforeEach(() => mocks.busyPorts.clear());

describe("listDjangoScripts", () => {
	it("is empty for a project without a Django manage.py", async () => {
		const project = memoryReader({ "manage.py": "print('not django')", "package.json": "{}" });

		expect(await listDjangoScripts(project, ROOT)).toEqual({});
	});

	it("finds manage.py at the root and falls back to system python", async () => {
		const scripts = await listDjangoScripts(memoryReader({ "manage.py": MANAGE }), ROOT);

		expect(scripts["django:runserver"]).toBe("python3 manage.py runserver");
		expect(scripts["django:migrate"]).toBe("python3 manage.py migrate");
		expect(scripts["django:pytest"]).toBeUndefined();
	});

	it("finds manage.py two folders down and prefers the shallowest", async () => {
		const project = memoryReader({
			"apps/api/manage.py": MANAGE,
			"backend/manage.py": MANAGE,
		});

		const launch = await resolveDjangoLaunch(project, ROOT, "django:runserver");

		expect(launch?.cwd).toBe(`${ROOT}/backend`);
	});

	it("ignores manage.py inside dependency folders", async () => {
		const project = memoryReader({ "node_modules/x/manage.py": MANAGE, "venv/lib/manage.py": MANAGE });

		expect(await listDjangoScripts(project, ROOT)).toEqual({});
	});

	it("offers pytest only when the project uses it", async () => {
		const project = memoryReader({ "manage.py": MANAGE, "pytest.ini": "[pytest]" });

		expect((await listDjangoScripts(project, ROOT))["django:pytest"]).toBe("python3 -m pytest");
	});
});

describe("resolveDjangoLaunch python choice", () => {
	const launchWith = async (tree: Record<string, string>) =>
		resolveDjangoLaunch(memoryReader({ "manage.py": MANAGE, ...tree }), ROOT, "django:runserver");

	it("uses a project venv by absolute path", async () => {
		const launch = await launchWith({ ".venv/bin/python": "" });

		expect(launch).toMatchObject({ command: `${ROOT}/.venv/bin/python`, args: ["manage.py", "runserver"] });
	});

	it("finds a Windows venv", async () => {
		const launch = await launchWith({ "venv/Scripts/python.exe": "" });

		expect(launch?.command).toBe(`${ROOT}/venv/Scripts/python.exe`);
	});

	it("uses a venv at the repo root when manage.py is in a subfolder", async () => {
		const project = memoryReader({ "backend/manage.py": MANAGE, ".venv/bin/python": "" });
		const launch = await resolveDjangoLaunch(project, ROOT, "django:migrate");

		expect(launch).toMatchObject({ command: `${ROOT}/.venv/bin/python`, cwd: `${ROOT}/backend` });
	});

	it.each([
		["uv.lock", "uv"],
		["poetry.lock", "poetry"],
		["pdm.lock", "pdm"],
		["Pipfile", "pipenv"],
	])("wraps python in the tool that owns %s", async (file, command) => {
		const launch = await launchWith({ [file]: "" });

		expect(launch).toMatchObject({ command, args: ["run", "python", "manage.py", "runserver"] });
	});

	it("recognises poetry from pyproject.toml alone", async () => {
		const launch = await launchWith({ "pyproject.toml": "[tool.poetry]\nname='x'" });

		expect(launch?.command).toBe("poetry");
	});

	it("prefers a local venv over a tool wrapper", async () => {
		const launch = await launchWith({ "poetry.lock": "", ".venv/bin/python": "" });

		expect(launch?.command).toBe(`${ROOT}/.venv/bin/python`);
	});
});

describe("resolveDjangoLaunch runserver port", () => {
	it("leaves runserver alone when 8000 is free", async () => {
		const launch = await resolveDjangoLaunch(memoryReader({ "manage.py": MANAGE }), ROOT, "django:runserver");

		expect(launch?.args).toEqual(["manage.py", "runserver"]);
	});

	it("steps up to the next free port when 8000 is taken", async () => {
		mocks.busyPorts.add(8000).add(8001);

		const launch = await resolveDjangoLaunch(memoryReader({ "manage.py": MANAGE }), ROOT, "django:runserver");

		expect(launch?.args).toEqual(["manage.py", "runserver", "8002"]);
	});

	it("does not touch the port for other commands", async () => {
		mocks.busyPorts.add(8000);

		const launch = await resolveDjangoLaunch(memoryReader({ "manage.py": MANAGE }), ROOT, "django:migrate");

		expect(launch?.args).toEqual(["manage.py", "migrate"]);
	});
});

describe("resolveDjangoLaunch fallbacks", () => {
	it("returns null for names that are not django scripts", async () => {
		expect(await resolveDjangoLaunch(memoryReader({ "manage.py": MANAGE }), ROOT, "dev")).toBeNull();
	});

	it("returns null for an unknown django verb", async () => {
		expect(await resolveDjangoLaunch(memoryReader({ "manage.py": MANAGE }), ROOT, "django:nope")).toBeNull();
	});

	it("returns null once the project is gone", async () => {
		expect(await resolveDjangoLaunch(memoryReader({}), ROOT, "django:runserver")).toBeNull();
	});
});
