import { currentOs } from "@/platform/exec";

import { joinPath, type ProjectReader } from "../stack-detection/project-reader";
import { findFreePort, isPortFree, waitForPortsFree } from "./dev-port";

/**
 * Makes a Django project runnable through the same Scripts pane as a Node one.
 *
 * Django has no package.json scripts, so the verbs are synthesised from
 * `manage.py` and namespaced with `django:`, which keeps them from colliding
 * with a real script in a repo that also has a frontend.
 *
 * The three things that differ between Django repos are resolved per project:
 * where `manage.py` lives, which Python runs it, and whether the dev-server
 * port is taken.
 */

export const DJANGO_SCRIPT_PREFIX = "django:";

const DEV_SERVER_PORT = 8000;
const SEARCH_DEPTH = 2;
const SKIPPED_FOLDERS = new Set(["node_modules", "venv", "env", "site-packages", "dist", "build", "__pycache__"]);
const VENV_FOLDERS = [".venv", "venv", "env", ".env"];
const VENV_PYTHONS = ["bin/python", "Scripts/python.exe"];

const TOOL_RUNNERS = [
	{ lockFile: "uv.lock", pyprojectTable: "[tool.uv]", command: "uv", args: ["run", "python"] },
	{ lockFile: "poetry.lock", pyprojectTable: "[tool.poetry]", command: "poetry", args: ["run", "python"] },
	{ lockFile: "pdm.lock", pyprojectTable: "[tool.pdm]", command: "pdm", args: ["run", "python"] },
	{ lockFile: "Pipfile", pyprojectTable: null, command: "pipenv", args: ["run", "python"] },
];

interface PythonRunner {
	command: string;
	args: string[];
	label: string;
}

interface DjangoScript {
	name: string;
	args: string[];
}

export interface DjangoLaunch {
	command: string;
	args: string[];
	cwd: string;
	env: Record<string, string>;
}

const readOrNull = (project: ProjectReader, path: string) => project.readText(path).catch(() => null);

async function isDjangoManage(project: ProjectReader, path: string) {
	const text = await readOrNull(project, path);

	return text?.includes("DJANGO_SETTINGS_MODULE") === true;
}

async function childFolders(project: ProjectReader, folder: string) {
	const entries = await project.list(folder).catch(() => []);

	return entries
		.filter((entry) => entry.isDirectory && !entry.name.startsWith(".") && !SKIPPED_FOLDERS.has(entry.name))
		.map((entry) => joinPath(folder, entry.name));
}

/** The shallowest folder holding Django's `manage.py`, searched breadth-first. */
async function findManageFolder(project: ProjectReader): Promise<string | null> {
	let level = [""];

	for (let depth = 0; depth <= SEARCH_DEPTH && level.length > 0; depth += 1) {
		const isManage = await Promise.all(level.map((folder) => isDjangoManage(project, joinPath(folder, "manage.py"))));
		const found = isManage.indexOf(true);
		if (found !== -1) return level[found];

		level = (await Promise.all(level.map((folder) => childFolders(project, folder)))).flat();
	}

	return null;
}

async function findVenvPython(project: ProjectReader, projectPath: string, folders: string[]) {
	for (const folder of folders) {
		for (const venv of VENV_FOLDERS) {
			for (const python of VENV_PYTHONS) {
				const relative = joinPath(joinPath(folder, venv), python);
				if (await project.exists(relative)) return { relative, absolute: joinPath(projectPath, relative) };
			}
		}
	}

	return null;
}

async function findToolRunner(project: ProjectReader, folders: string[]) {
	for (const folder of folders) {
		const pyproject = (await readOrNull(project, joinPath(folder, "pyproject.toml"))) ?? "";

		for (const tool of TOOL_RUNNERS) {
			const declared = tool.pyprojectTable !== null && pyproject.includes(tool.pyprojectTable);
			if (declared || (await project.exists(joinPath(folder, tool.lockFile)))) return tool;
		}
	}

	return null;
}

/**
 * Python's own environment wins over a tool wrapper: a project-local venv is
 * what its owner activates by hand, and works even when the wrapper isn't on
 * the PATH. The manage folder is checked before the repo root.
 */
async function resolvePython(project: ProjectReader, projectPath: string, manageFolder: string): Promise<PythonRunner> {
	const folders = manageFolder === "" ? [""] : [manageFolder, ""];

	const venvPython = await findVenvPython(project, projectPath, folders);
	if (venvPython) return { command: venvPython.absolute, args: [], label: venvPython.relative };

	const tool = await findToolRunner(project, folders);
	if (tool) return { command: tool.command, args: tool.args, label: `${tool.command} ${tool.args.join(" ")}` };

	const system = (await currentOs()) === "windows" ? "python" : "python3";

	return { command: system, args: [], label: system };
}

async function hasPytest(project: ProjectReader, folder: string) {
	for (const marker of ["pytest.ini", "conftest.py"]) {
		if (await project.exists(joinPath(folder, marker))) return true;
	}

	return ((await readOrNull(project, joinPath(folder, "pyproject.toml"))) ?? "").includes("pytest");
}

async function scriptsFor(project: ProjectReader, manageFolder: string): Promise<DjangoScript[]> {
	const manage = (name: string, ...args: string[]) => ({ name, args: ["manage.py", name, ...args] });
	const scripts = [
		manage("runserver"),
		manage("migrate"),
		manage("makemigrations"),
		manage("showmigrations"),
		manage("test"),
		manage("shell"),
		manage("createsuperuser"),
		manage("collectstatic"),
		manage("check"),
	];

	if (await hasPytest(project, manageFolder)) scripts.push({ name: "pytest", args: ["-m", "pytest"] });

	return scripts;
}

async function resolveContext(project: ProjectReader, projectPath: string) {
	const manageFolder = await findManageFolder(project);
	if (manageFolder === null) return null;

	return {
		manageFolder,
		python: await resolvePython(project, projectPath, manageFolder),
		scripts: await scriptsFor(project, manageFolder),
	};
}

/**
 * The `django:*` entries for a project, shaped like package.json scripts so the
 * Scripts pane can render them without knowing what Django is. Empty when the
 * folder holds no Django project.
 */
export async function listDjangoScripts(project: ProjectReader, projectPath: string): Promise<Record<string, string>> {
	const context = await resolveContext(project, projectPath);
	if (!context) return {};

	return Object.fromEntries(
		context.scripts.map((script) => [
			`${DJANGO_SCRIPT_PREFIX}${script.name}`,
			[context.python.label, ...script.args].join(" "),
		]),
	);
}

export function isDjangoScript(scriptName: string) {
	return scriptName.startsWith(DJANGO_SCRIPT_PREFIX);
}

/** Waits for the dev-server port to be released, so a restart can rebind it. */
export function waitForDjangoPortFree(): Promise<void> {
	return waitForPortsFree([DEV_SERVER_PORT]);
}

/**
 * What to spawn for a `django:*` script, run from the folder holding
 * `manage.py` the way its owner would. Null when the name is unknown or the
 * project has since gone away, so the caller can fall back to the npm path.
 *
 * `runserver` steps up to the next free port when 8000 is taken.
 */
export async function resolveDjangoLaunch(
	project: ProjectReader,
	projectPath: string,
	scriptName: string,
): Promise<DjangoLaunch | null> {
	if (!isDjangoScript(scriptName)) return null;

	const context = await resolveContext(project, projectPath);
	const script = context?.scripts.find((entry) => `${DJANGO_SCRIPT_PREFIX}${entry.name}` === scriptName);
	if (!context || !script) return null;

	const args = [...context.python.args, ...script.args];
	if (script.name === "runserver" && !(await isPortFree(DEV_SERVER_PORT))) {
		args.push(String(await findFreePort(DEV_SERVER_PORT + 1)));
	}

	return {
		command: context.python.command,
		args,
		cwd: joinPath(projectPath, context.manageFolder),
		env: { PYTHONUNBUFFERED: "1" },
	};
}
