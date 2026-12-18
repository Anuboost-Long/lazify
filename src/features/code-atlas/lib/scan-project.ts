import { listFolderTree, readSmallText } from "@/platform/folders";
import path from "@/shared/lib/path";

import { analyzeWorkspace } from "./analyze-workspace";
import { ANALYSIS_VERSION, detectProjects, type ManifestFile } from "./detect-projects";
import { buildProjectGraph, type ProjectScan, type SourceFile } from "./project-graph";
import { loadSnapshot, saveSnapshot } from "./scan-cache";
import { fingerprintOf, isRelevantChange } from "./scan-fingerprint";

const SCANNED_EXTENSIONS = new Set([
	".ts",
	".tsx",
	".js",
	".jsx",
	".mjs",
	".cjs",
	".mts",
	".cts",
	".vue",
	".svelte",
	".cs",
	".py",
]);

/** Dependencies, build output and caches: never part of the architecture, wherever they sit. */
const SKIPPED_FOLDERS = [
	"node_modules",
	".git",
	"dist",
	"build",
	"out",
	".next",
	".nuxt",
	".svelte-kit",
	".expo",
	".turbo",
	".vite",
	".cache",
	".parcel-cache",
	"coverage",
	".nyc_output",
	"bin",
	"obj",
	"target",
	"vendor",
	".venv",
	"venv",
	"__pycache__",
	".idea",
	".vscode",
	".vs",
	"TestResults",
	".chain",
	".cached",
	"release",
	"release-updates",
	"storybook-static",
	"tmp",
	"Migrations",
	"site-packages",
	".tmp",
	".lazify",
];

/** EF designer files, source-generator output and migration snapshots: not the project's own code. */
const GENERATED_CSHARP = /\.(?:Designer|g|g\.i)\.cs$|ModelSnapshot\.cs$/;

/** Migrations, tests and caches of a Python project: not the endpoints or the code they run. */
const PYTHON_NON_APP_FOLDER = /(?:^|\/)(?:migrations|tests?|__pycache__)\//;
const PYTHON_TEST_FILE = /^(?:test_.*|conftest|.*_test)\.py$/;
const isNonAppPython = (relativePath: string, name: string) =>
	name.endsWith(".py") && (PYTHON_NON_APP_FOLDER.test(relativePath) || PYTHON_TEST_FILE.test(name));

/** `.env`, `.env.local`, `.env.production`…: mapped by name, never read, so secrets stay where they are. */
const ENV_FILE = /^\.env(\.[\w.-]+)?$/;

/**
 * Folder names the project's own `.gitignore` ignores: the best record of what's
 * generated. Only plain names count; a glob or a nested path can't be matched by
 * name without risking a real folder elsewhere.
 */
async function ignoredFolderNames(root: string) {
	const text = await readSmallText(`${root}/.gitignore`, 64 * 1024).catch(() => "");
	return text
		.split("\n")
		.map((line) => line.trim().replace(/^\//, "").replace(/\/$/, ""))
		.filter((line) => line && !line.startsWith("#") && !line.startsWith("!") && /^[\w.-]+$/.test(line));
}

const MANIFEST_NAMES = new Set([
	"package.json",
	"manage.py",
	"pyproject.toml",
	"requirements.txt",
	"tsconfig.json",
	"jsconfig.json",
]);
const isManifest = (name: string) => MANIFEST_NAMES.has(name) || name.endsWith(".csproj");
const MAX_MANIFEST_BYTES = 256 * 1024;

/** What the scan reads: source files, minus generated ones, plus env files by name. */
async function listProject(root: string) {
	const skipped = [...new Set([...SKIPPED_FOLDERS, ...(await ignoredFolderNames(root))])];
	const entries = await listFolderTree(root, skipped);
	const files = entries.filter((entry) => entry.kind === "file");
	const sources = files.filter((entry) => {
		const name = path.basename(entry.path);
		return (
			SCANNED_EXTENSIONS.has(path.extname(name).toLowerCase()) &&
			!name.endsWith(".d.ts") &&
			!GENERATED_CSHARP.test(name) &&
			!isNonAppPython(path.relative(root, entry.path), name) &&
			!name.includes(".min.") &&
			entry.size <= MAX_FILE_BYTES
		);
	});
	const env = files.filter((entry) => ENV_FILE.test(path.basename(entry.path)));
	const tooBig = files.filter(
		(entry) => SCANNED_EXTENSIONS.has(path.extname(entry.path).toLowerCase()) && entry.size > MAX_FILE_BYTES,
	).length;
	const manifests = files.filter((entry) => isManifest(path.basename(entry.path)));
	return {
		sources: sources.map((entry) => entry.path),
		env: env.map((entry) => entry.path),
		manifests: manifests.map((entry) => entry.path),
		tooBig,
		fingerprint: fingerprintOf(
			[...sources, ...env, ...manifests].map((entry) => ({
				path: path.relative(root, entry.path),
				size: entry.size,
				modifiedMs: entry.modifiedMs,
			})),
			ANALYSIS_VERSION,
		),
	};
}
/** Past this many files the map would be too dense to read; the shallowest are kept. */
const MAX_FILES = 3000;
const MAX_FILE_BYTES = 400 * 1024;
/** Files read at once. */
const READERS = 24;

/** Whether a change the folder watch reported is to something the scan reads. */
export function isSourceChange(root: string, changedPath: string) {
	return isRelevantChange(path.relative(root, changedPath), {
		skipped: new Set(SKIPPED_FOLDERS),
		extensions: SCANNED_EXTENSIONS,
		isManifest,
		isEnvFile: (name) => ENV_FILE.test(name),
	});
}

/** Finished scans for this session, so going back to a project is instant. */
const scans = new Map<string, ProjectScan>();

export function cachedScan(root: string) {
	return scans.get(root);
}

/**
 * Reads a project's JavaScript and TypeScript sources through Chain and builds
 * its atlas graph. Generated type declarations are skipped; a file too big or
 * unreadable is counted and reported, never guessed at.
 */
export async function scanProject(
	root: string,
	name: string,
	onProgress: (read: number, total: number) => void,
	signal: AbortSignal,
): Promise<ProjectScan> {
	const listed = await listProject(root);
	const saved = await loadSnapshot(root);
	if (saved?.fingerprint === listed.fingerprint) {
		onProgress(1, 1);
		scans.set(root, saved.scan);
		return saved.scan;
	}
	const found = listed.sources;
	found.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
	const chosen = found.slice(0, MAX_FILES);

	const sources: SourceFile[] = [];
	let unreadable = 0;
	let next = 0;
	let done = 0;
	// A small pool of readers, each taking the next file as soon as it's free.
	const reader = async (): Promise<void> => {
		if (signal.aborted) throw new DOMException("The scan was cancelled.", "AbortError");
		const file = chosen[next++];
		if (file === undefined) return;
		const text = await readSmallText(file, MAX_FILE_BYTES).catch(() => null);
		if (text === null) unreadable++;
		else sources.push({ path: path.relative(root, file), text });
		onProgress(++done, chosen.length);
		return reader();
	};
	await Promise.all(Array.from({ length: READERS }, reader));

	for (const file of listed.env) {
		sources.push({
			path: path.relative(root, file),
			text: "",
			summary: "Environment settings. Only the name is mapped; values are never read.",
		});
	}
	const manifestTexts = await Promise.all(
		listed.manifests.map(async (file): Promise<ManifestFile | null> => {
			const text = await readSmallText(file, MAX_MANIFEST_BYTES).catch(() => null);
			return text === null ? null : { path: path.relative(root, file), text };
		}),
	);
	const manifests = manifestTexts.filter((manifest) => manifest !== null);
	const scan = buildProjectGraph(name, root, sources);
	const analysis = await analyzeWorkspace(detectProjects(manifests, name), sources, manifests, signal);
	scan.graph.projects = analysis.projects;
	scan.graph.records = analysis.records;
	const fileIds = new Set(scan.graph.nodes.filter((node) => node.kind === "file").map((node) => node.id));
	scan.graph.edges.push(
		...analysis.records.edges.filter(
			(edge) => edge.kind === "imports" && fileIds.has(edge.from) && fileIds.has(edge.to),
		),
	);
	scan.warnings.push(...analysis.warnings);
	if (listed.tooBig)
		scan.warnings.push(`${listed.tooBig} source files are over 400 KB, likely generated, and are left out.`);
	if (found.length > MAX_FILES)
		scan.warnings.push(`Only the ${MAX_FILES} shallowest of ${found.length} source files are on the map.`);
	if (unreadable) scan.warnings.push(`${unreadable} files were too big or couldn't be read, and are left out.`);
	if (signal.aborted) throw new DOMException("The scan was cancelled.", "AbortError");
	if (analysis.failed) return scan;
	scans.set(root, scan);
	void saveSnapshot(root, listed.fingerprint, scan);
	return scan;
}
