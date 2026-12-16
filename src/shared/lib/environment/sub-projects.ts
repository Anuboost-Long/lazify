import { joinPath, type ProjectReader } from "../stack-detection/project-reader";

const SEARCH_DEPTH = 2;
const KEY_SEPARATOR = "::";
const SKIPPED_FOLDERS = new Set(["node_modules", "venv", "env", "site-packages", "dist", "build", "__pycache__"]);

export interface SubProject {
	/** Folder relative to the repo root; "" for the root itself. */
	folder: string;
	hasPackageJson: boolean;
	hasDotnet: boolean;
	hasDjango: boolean;
}

async function describeFolder(project: ProjectReader, folder: string): Promise<SubProject | null> {
	const entries = await project.list(folder).catch(() => []);
	const files = entries.filter((entry) => !entry.isDirectory).map((entry) => entry.name);

	const hasPackageJson = files.includes("package.json");
	const hasDotnet = files.some((name) => /\.(csproj|sln)$/.test(name));
	const manage = files.includes("manage.py")
		? await project.readText(joinPath(folder, "manage.py")).catch(() => null)
		: null;
	const hasDjango = manage?.includes("DJANGO_SETTINGS_MODULE") === true;

	return hasPackageJson || hasDotnet || hasDjango ? { folder, hasPackageJson, hasDotnet, hasDjango } : null;
}

async function childFolders(project: ProjectReader, folder: string) {
	const entries = await project.list(folder).catch(() => []);

	return entries
		.filter((entry) => entry.isDirectory && !entry.name.startsWith(".") && !SKIPPED_FOLDERS.has(entry.name))
		.map((entry) => joinPath(folder, entry.name));
}

async function searchLevel(project: ProjectReader, folders: string[], depth: number): Promise<SubProject[]> {
	if (folders.length === 0) return [];

	const described = await Promise.all(folders.map((folder) => describeFolder(project, folder)));
	const found = described.filter((entry) => entry !== null);
	if (depth === SEARCH_DEPTH) return found;

	const open = folders.filter((folder, index) => folder === "" || described[index] === null);
	const next = (await Promise.all(open.map((folder) => childFolders(project, folder)))).flat();

	return [...found, ...(await searchLevel(project, next, depth + 1))];
}

/**
 * Every folder that is a project of its own, the root first and then the rest
 * level by level. A folder that is a project is not searched any further,
 * except the root, whose workspaces live beneath it.
 */
export function findSubProjects(project: ProjectReader): Promise<SubProject[]> {
	return searchLevel(project, [""], 0);
}

export function subProjectScriptKey(folder: string, name: string) {
	return folder === "" ? name : `${folder}${KEY_SEPARATOR}${name}`;
}

/** The inverse of `subProjectScriptKey`; an unprefixed key belongs to the root. */
export function splitScriptKey(key: string) {
	const at = key.indexOf(KEY_SEPARATOR);

	return at === -1
		? { folder: "", name: key }
		: { folder: key.slice(0, at), name: key.slice(at + KEY_SEPARATOR.length) };
}

export interface ScriptApp {
	folder: string;
	label: string;
	entries: [key: string, command: string][];
}

/** Scripts grouped by the app they belong to, in the order the apps first appear. */
export function groupScriptsByApp(entries: [string, string][]): ScriptApp[] {
	const apps: ScriptApp[] = [];

	for (const entry of entries) {
		const { folder } = splitScriptKey(entry[0]);
		const app = apps.find((candidate) => candidate.folder === folder);
		if (app) app.entries.push(entry);
		else apps.push({ folder, label: folder, entries: [entry] });
	}

	for (const app of apps) if (app.folder === "") app.label = rootAppLabel(app.entries);

	return apps;
}

function rootAppLabel(entries: [string, string][]) {
	return entries.some(([, command]) => command.startsWith("chain ")) ? "desktop" : ".";
}

/** `dev (apps/web)` for a prefixed key, the plain name for the root's. */
export function scriptLabel(key: string) {
	const { folder, name } = splitScriptKey(key);

	return folder ? `${name} (${folder})` : name;
}
