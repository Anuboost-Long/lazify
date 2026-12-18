import path from "@/shared/lib/path";

import type { AtlasEdge, AtlasGraph, AtlasNode, Confidence, DistrictRole } from "./atlas-graph";

export interface SourceFile {
	/** Relative to the project root, with forward slashes. */
	path: string;
	text: string;
	/** Said about the file instead of reading it, as for env files. */
	summary?: string;
}

export interface ProjectScan {
	graph: AtlasGraph;
	/** Things the map could not show faithfully, in plain words. */
	warnings: string[];
	externalImports: number;
}

const RESOLVE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".vue", ".svelte"];

/** Folder names that say what a district does. Checked in this order, so "routes" reads as API before UI. */
const ROLE_NAMES: [DistrictRole, string[]][] = [
	[
		"api",
		[
			"api",
			"apis",
			"routes",
			"route",
			"router",
			"server",
			"endpoints",
			"handlers",
			"http",
			"graphql",
			"trpc",
			"platform",
		],
	],
	[
		"data",
		[
			"db",
			"data",
			"database",
			"models",
			"model",
			"repositories",
			"repository",
			"prisma",
			"schema",
			"schemas",
			"store",
			"stores",
			"storage",
			"entities",
			"migrations",
		],
	],
	[
		"ui",
		[
			"ui",
			"components",
			"component",
			"pages",
			"page",
			"views",
			"screens",
			"app",
			"layouts",
			"features",
			"feature",
			"widgets",
			"styles",
			"hooks",
			"website",
		],
	],
	[
		"services",
		["services", "service", "lib", "libs", "core", "domain", "utils", "util", "helpers", "shared", "common", "node"],
	],
];

function roleOf(...names: string[]): DistrictRole {
	for (const name of names) {
		const lowered = name.toLowerCase();
		if (lowered.endsWith("controller") || lowered.endsWith("controllers")) return "controllers";
		const match = ROLE_NAMES.find(([, words]) => words.includes(lowered));
		if (match) return match[0];
	}
	return "unknown";
}

const titleCase = (name: string) =>
	name
		.split(/[-_\s]+/)
		.filter(Boolean)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join(" ");

interface Group {
	dir: string;
	name: string;
	role: DistrictRole;
	files: string[];
}

/**
 * The districts: one per top-level folder of the project, as it is on disk, plus the
 * project itself for its loose root files. A big folder is never split and a small one
 * never folded away: its subfolders become the floors of its building.
 */
function districtsOf(files: string[], projectName: string): Group[] {
	const top = new Map<string, string[]>();
	for (const file of files) {
		const [first, ...rest] = file.split("/");
		const dir = rest.length ? first : ".";
		top.set(dir, [...(top.get(dir) ?? []), file]);
	}
	return [...top]
		.map(([dir, members]): Group => {
			const segment = dir === "." ? "" : dir;
			return {
				dir,
				name: segment ? titleCase(segment) : projectName,
				role: segment ? roleOf(segment) : "unknown",
				files: members,
			};
		})
		.sort((a, b) => b.files.length - a.files.length || a.dir.localeCompare(b.dir));
}

const EXPORT_PATTERN = /^\s*export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(\w+)\*?\s+([A-Za-z_$][\w$]*)/;
const DECLARATION_KINDS: Record<string, AtlasNode["kind"]> = {
	function: "function",
	const: "function",
	let: "function",
	var: "function",
	class: "class",
	abstract: "class",
	interface: "type",
	type: "type",
	enum: "type",
};

/** Kept to patterns that can't backtrack; `from "x"` covers every import and re-export form. */
const IMPORT_PATTERNS = [
	/\bfrom\s+["']([^"'\n]+)["']/g,
	/^import\s+["']([^"'\n]+)["']/gm,
	/\bimport\(["']([^"'\n]+)["']\)/g,
	/\brequire\(["']([^"'\n]+)["']\)/g,
];

type Resolved = { file: string; confidence: Confidence } | "external" | null;

/** Where an import points, and how sure we are: exact for relative and `@/` paths, a guess for other aliases. */
function resolver(files: string[]) {
	const known = new Set(files);
	const withExtension = (base: string): string | null => {
		const normal = path.normalize(base);
		if (known.has(normal)) return normal;
		for (const extension of RESOLVE_EXTENSIONS) {
			if (known.has(normal + extension)) return normal + extension;
			if (known.has(`${normal}/index${extension}`)) return `${normal}/index${extension}`;
		}
		// `./thing.js` written for a `thing.ts` source, as ESM TypeScript projects do.
		const stripped = normal.replace(/\.[mc]?js$/, "");
		return stripped === normal ? null : withExtension(stripped);
	};
	const bySuffix = (rest: string) => {
		const matches = files.filter((file) =>
			RESOLVE_EXTENSIONS.some(
				(extension) => file.endsWith(`/${rest}${extension}`) || file.endsWith(`/${rest}/index${extension}`),
			),
		);
		matches.sort((a, b) => a.length - b.length);
		return matches[0] ?? null;
	};

	return (from: string, specifier: string): Resolved => {
		if (specifier.startsWith(".")) {
			const file = withExtension(path.join(path.dirname(from), specifier));
			return file ? { file, confidence: "verified" } : null;
		}
		if (/^[@~#]\//.test(specifier)) {
			const rest = specifier.slice(2);
			const file = withExtension(`src/${rest}`) ?? withExtension(rest) ?? bySuffix(rest);
			return file ? { file, confidence: "verified" } : null;
		}
		const guess = bySuffix(specifier);
		return guess ? { file: guess, confidence: "inferred" } : "external";
	};
}

const lineAt = (text: string, offset: number) => text.slice(0, offset).split("\n").length;

/** A file's exported declarations, each running until the next one starts. */
function symbolsOf(source: SourceFile, fileId: string): AtlasNode[] {
	const lines = source.text.split("\n");
	const found = lines.flatMap((line, at) => {
		const match = EXPORT_PATTERN.exec(line);
		const kind = match && DECLARATION_KINDS[match[1]];
		return match && kind ? [{ name: match[2], kind, line: at + 1 }] : [];
	});
	const unique = found.filter((symbol, at) => found.findIndex((other) => other.name === symbol.name) === at);
	return unique.map((symbol, at) => ({
		id: `sym:${source.path}#${symbol.name}`,
		kind: symbol.kind,
		name: symbol.name,
		path: source.path,
		parentId: fileId,
		startLine: symbol.line,
		endLine: (unique[at + 1]?.line ?? lines.length + 1) - 1,
	}));
}

function importEdge(
	source: SourceFile,
	fileId: string,
	file: string,
	confidence: Confidence,
	specifier: string,
	offset: number,
): AtlasEdge {
	return {
		id: `imports:${fileId}->file:${file}`,
		from: fileId,
		to: `file:${file}`,
		kind: "imports",
		confidence,
		evidence: { path: source.path, line: lineAt(source.text, offset) },
		note: confidence === "inferred" ? `Matched "${specifier}" by path; check the alias.` : undefined,
	};
}

/** A file's imports of other project files, each with the line it's written on. */
function importsOf(source: SourceFile, fileId: string, resolve: ReturnType<typeof resolver>) {
	const edges = new Map<string, AtlasEdge>();
	let external = 0;
	let unresolved = 0;
	for (const pattern of IMPORT_PATTERNS) {
		for (const match of source.text.matchAll(pattern)) {
			const target = resolve(source.path, match[1]);
			if (target === "external") external++;
			else if (!target) unresolved++;
			else if (target.file !== source.path && !edges.has(`imports:${fileId}->file:${target.file}`)) {
				const edge = importEdge(source, fileId, target.file, target.confidence, match[1], match.index ?? 0);
				edges.set(edge.id, edge);
			}
		}
	}
	return { edges: [...edges.values()], external, unresolved };
}

/**
 * The folders inside a district, down to each file's own folder, so a district
 * can be opened layer by layer. Returns the folder nodes and each file's folder.
 */
function folderTree(group: Group) {
	const folders = new Map<string, AtlasNode>();
	const folderOfFile = new Map<string, string>();
	const districtId = `dir:${group.dir}`;
	const folder = (dir: string, name: string, parentId: string) => {
		const id = `dir:${dir}`;
		if (!folders.has(id)) folders.set(id, { id, kind: "directory", name, path: dir, parentId });
		return id;
	};

	for (const file of group.files) {
		const inside = group.dir === "." ? file : file.slice(group.dir.length + 1);
		let parentId = districtId;
		let dir = group.dir === "." ? "" : group.dir;
		for (const segment of inside.split("/").slice(0, -1)) {
			dir = dir ? `${dir}/${segment}` : segment;
			parentId = folder(dir, segment, parentId);
		}
		folderOfFile.set(file, parentId);
	}
	return { folders: [...folders.values()], folderOfFile };
}

/**
 * A real project as an atlas graph: districts from its folders, files, their
 * exported symbols, and import links with the line that makes each one. Only
 * imports are claimed; calls between functions are not traced here.
 */
export function buildProjectGraph(name: string, root: string, sources: SourceFile[]): ProjectScan {
	const ordered = [...sources].sort((a, b) => a.path.localeCompare(b.path));
	const paths = ordered.map((source) => source.path);
	const groups = districtsOf(paths, name);
	const trees = groups.map(folderTree);
	const folderOfFile = new Map(trees.flatMap((tree) => [...tree.folderOfFile]));
	const resolve = resolver(paths);

	const nodes: AtlasNode[] = [
		...groups.map((group): AtlasNode => ({
			id: `dir:${group.dir}`,
			kind: "directory",
			name: group.name,
			path: group.dir,
			parentId: null,
		})),
		...trees.flatMap((tree) => tree.folders),
	];
	const edges: AtlasEdge[] = [];
	let externalImports = 0;
	let unresolved = 0;

	for (const source of ordered) {
		const fileId = `file:${source.path}`;
		// The import and export patterns read JavaScript; run on C# or Python they would match text inside strings.
		const isScript = !/\.(cs|py)$/.test(source.path);
		nodes.push(
			{
				id: fileId,
				kind: "file",
				name: path.basename(source.path),
				path: source.path,
				parentId: folderOfFile.get(source.path) ?? null,
				summary: source.summary,
				lines: lineAt(source.text, source.text.length),
			},
			...(isScript ? symbolsOf(source, fileId) : []),
		);
		const imports = isScript ? importsOf(source, fileId, resolve) : { edges: [], external: 0, unresolved: 0 };
		edges.push(...imports.edges);
		externalImports += imports.external;
		unresolved += imports.unresolved;
	}

	return {
		graph: {
			project: { name, simulated: false, root },
			nodes,
			edges,
			districts: groups.map((group) => ({
				nodeId: `dir:${group.dir}`,
				role: group.role,
				description: `${group.files.length} files in ${group.dir === "." ? "the project root" : group.dir}.`,
			})),
			journeys: [],
		},
		warnings: unresolved ? [`${unresolved} imports point at files that couldn't be found; they're left out.`] : [],
		externalImports,
	};
}
