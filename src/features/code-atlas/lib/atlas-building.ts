import type { AtlasIndex, AtlasNode } from "./atlas-graph";
import { orderedChildren } from "./atlas-layout";

/** The cut-away building model's measures (`asset/code-atlas/cutaway/`): lobby height, one storey, the roof's crown. */
export const GROUND_HEIGHT = 2.15;
export const FLOOR_HEIGHT = 1.69;
export const ROOF_HEIGHT = 1.41;
/** The floor plate, the part of the model a floor's outline and highlight follow. */
export const FLOOR_WIDTH = 9.2;
export const FLOOR_DEPTH = 7.9;
/** How many different storeys the model has. */
export const FLOOR_TEMPLATES = 7;
/** How many floors a tower shows. Beyond it, folders are grouped; every file stays on some floor. */
export const MAX_FLOORS = 8;
/** A folder with this many files or fewer isn't split into floors. */
const SINGLE_FLOOR_FILES = 8;

/** `directory` floors are one real folder; `semantic` ones are a rule's grouping and say so. */
export type GroupKind = "directory" | "semantic";

export type FileRole =
	"components" | "hooks" | "services" | "tests" | "types" | "config" | "utilities" | "data" | "other";

/** Why a semantic floor holds its files: a file role, or the folders that didn't get a floor of their own. */
export type FloorRule = FileRole | "more-folders";

export interface Floor {
	/** The folder's own id for a directory floor; `group:<scene>:<rule>` for a semantic one. */
	id: string;
	groupKind: GroupKind;
	rule: FloorRule | "folder";
	/** The folder's name for a directory floor; empty for a semantic one, which is named from its rule. */
	name: string;
	scopePath: string;
	/** 1 is the lowest storey above the lobby. */
	level: number;
	fileIds: string[];
	/** The real folders this floor holds: itself for a directory floor, the grouped ones for "more folders". */
	folderIds: string[];
}

/** A folder seen as one building: its floors stacked, its own loose files in the lobby. */
export interface Building {
	sceneId: string;
	floors: Floor[];
	/** Files of the open folder that sit on no floor: its own, beside its subfolders. */
	lobbyFileIds: string[];
	fileCount: number;
	height: number;
	/** Which floor each file is on, when it's on one. */
	floorOfFile: Map<string, string>;
	floorOfFolder: Map<string, string>;
}

export const floorBottom = (level: number) => GROUND_HEIGHT + (level - 1) * FLOOR_HEIGHT;

const ROLE_PATTERNS: [FileRole, RegExp][] = [
	["tests", /(\.|-|_)(test|spec)\.|(^|\/)(__tests__|tests?)\//i],
	["types", /\.d\.ts$|(^|\/)types?\/|\.types?\./i],
	["hooks", /(^|\/)use[-A-Z][^/]*\.[jt]sx?$/],
	["config", /config|constants?|settings|\.env/i],
	["components", /\.(tsx|jsx|vue|svelte)$/i],
	["services", /service|client|repositor|api/i],
	["data", /model|schema|entity|store|reducer|slice/i],
	["utilities", /util|helper|(^|\/)lib\//i],
];

/** A file's role from its path, by fixed rules, so the same file always lands on the same floor. */
export function roleOf(path: string): FileRole {
	return ROLE_PATTERNS.find(([, pattern]) => pattern.test(path))?.[0] ?? "other";
}

const byFileCountDesc = (counts: Map<string, number>) => (a: AtlasNode, b: AtlasNode) =>
	(counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name);

function directoryFloors(index: AtlasIndex, sceneId: string, folders: AtlasNode[]): Omit<Floor, "level">[] {
	const counts = new Map(folders.map((folder) => [folder.id, index.filesIn(folder.id).length]));
	const kept =
		folders.length > MAX_FLOORS ? [...folders].sort(byFileCountDesc(counts)).slice(0, MAX_FLOORS - 1) : folders;
	const rest = folders.filter((folder) => !kept.includes(folder));
	const floors: Omit<Floor, "level">[] = kept
		.sort((a, b) => folders.indexOf(a) - folders.indexOf(b))
		.map((folder) => ({
			id: folder.id,
			groupKind: "directory",
			rule: "folder",
			name: folder.name,
			scopePath: folder.path,
			fileIds: index.filesIn(folder.id).map((file) => file.id),
			folderIds: [folder.id],
		}));
	if (rest.length) {
		floors.push({
			id: `group:${sceneId}:more-folders`,
			groupKind: "semantic",
			rule: "more-folders",
			name: "",
			scopePath: index.node(sceneId)?.path ?? "",
			fileIds: rest.flatMap((folder) => index.filesIn(folder.id).map((file) => file.id)),
			folderIds: rest.map((folder) => folder.id),
		});
	}
	return floors;
}

/** A flat folder's files grouped by role; roles too small to fill a floor share "other". */
function roleFloors(index: AtlasIndex, sceneId: string, files: AtlasNode[]): Omit<Floor, "level">[] {
	const byRole = new Map<FileRole, string[]>();
	for (const file of files) byRole.set(roleOf(file.path), [...(byRole.get(roleOf(file.path)) ?? []), file.id]);
	if (byRole.size < 2) return [];
	const ranked = [...byRole].sort(([a, left], [b, right]) => right.length - left.length || a.localeCompare(b));
	const kept = ranked.slice(0, MAX_FLOORS).filter(([role]) => role !== "other");
	const keptRoles = new Set(kept.map(([role]) => role));
	const other = ranked.filter(([role]) => !keptRoles.has(role)).flatMap(([, ids]) => ids);
	const groups = other.length ? [...kept, ["other" as FileRole, other] as const] : kept;
	return groups.map(([role, fileIds]) => ({
		id: `group:${sceneId}:${role}`,
		groupKind: "semantic",
		rule: role,
		name: "",
		scopePath: index.node(sceneId)?.path ?? "",
		fileIds,
		folderIds: [],
	}));
}

const buildings = new WeakMap<AtlasIndex, Map<string, Building>>();

/**
 * A folder as a building. Real subfolders become floors, at most `MAX_FLOORS`: the
 * biggest keep a floor, and one semantic floor holds the rest. A flat folder with
 * enough files splits by file role; a small one stays a single floor. Every file
 * of the folder is on exactly one floor or in the lobby.
 */
export function buildingOf(index: AtlasIndex, sceneId: string): Building {
	const cached = buildings.get(index)?.get(sceneId);
	if (cached) return cached;

	const children = orderedChildren(index, sceneId);
	const folders = children.filter((node) => node.kind === "directory");
	const loose = children.filter((node) => node.kind === "file");
	let planned: Omit<Floor, "level">[] = [];
	if (folders.length) planned = directoryFloors(index, sceneId, folders);
	else if (loose.length > SINGLE_FLOOR_FILES) planned = roleFloors(index, sceneId, loose);
	const floors = planned.map((floor, at): Floor => ({ ...floor, level: at + 1 }));

	const floorOfFile = new Map(floors.flatMap((floor) => floor.fileIds.map((id) => [id, floor.id] as const)));
	const floorOfFolder = new Map(floors.flatMap((floor) => floor.folderIds.map((id) => [id, floor.id] as const)));
	const building: Building = {
		sceneId,
		floors,
		lobbyFileIds: floors.length && folders.length ? loose.map((file) => file.id) : [],
		fileCount: index.filesIn(sceneId).length,
		height: floorBottom(floors.length + 1) + ROOF_HEIGHT,
		floorOfFile,
		floorOfFolder,
	};
	buildings.set(index, (buildings.get(index) ?? new Map()).set(sceneId, building));
	return building;
}

/** Where the camera looks to take in the whole tower, and how many world units it fits across. */
export function buildingCamera(building: Building): { target: [number, number, number]; span: number } {
	return { target: [-1.2, building.height / 2, 1.2], span: Math.max(18, building.height * 1.2 + 8) };
}

/** The floor holding `nodeId` (a floor itself, a file, or a folder inside the building), or null on none. */
export function floorIdOf(index: AtlasIndex, building: Building, nodeId: string | null) {
	if (!nodeId || nodeId === building.sceneId) return null;
	if (building.floors.some((floor) => floor.id === nodeId)) return nodeId;
	const file = index.fileOf(nodeId);
	if (file) return building.floorOfFile.get(file.id) ?? null;
	const folder = index.childUnder(nodeId, building.sceneId);
	return folder ? (building.floorOfFolder.get(folder) ?? null) : null;
}

export interface FolderStats {
	files: number;
	folders: number;
	symbols: number;
	lines: number;
	/** Other places this scope's files import from, with how many imports lead to each. */
	uses: { id: string; count: number }[];
	/** Other places whose files import from this scope. */
	usedBy: { id: string; count: number }[];
}

/**
 * Facts about a set of files: their size, and which neighbours they import from or
 * are imported by. A neighbour is a sibling floor of the open folder, or else the
 * district it lives in.
 */
export function scopeStats(index: AtlasIndex, fileIds: string[], folders: number, sceneId: string): FolderStats {
	const files = fileIds.flatMap((id) => index.node(id) ?? []);
	const inside = new Set(fileIds);
	const placeOf = (id: string) => index.childUnder(id, sceneId) ?? index.districtOf(id)?.nodeId ?? index.fileOf(id)?.id;
	const tally = (found: Map<string, number>, id: string | undefined) => {
		if (id) found.set(id, (found.get(id) ?? 0) + 1);
	};
	const uses = new Map<string, number>();
	const usedBy = new Map<string, number>();
	for (const file of files) {
		const { incoming, outgoing } = index.edgesOf(file.id);
		for (const edge of outgoing) {
			if (edge.kind === "imports" && !inside.has(index.fileOf(edge.to)?.id ?? "")) tally(uses, placeOf(edge.to));
		}
		for (const edge of incoming) {
			if (edge.kind === "imports" && !inside.has(index.fileOf(edge.from)?.id ?? "")) tally(usedBy, placeOf(edge.from));
		}
	}
	const ranked = (found: Map<string, number>) =>
		[...found].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count);
	return {
		files: files.length,
		folders,
		symbols: files.reduce((total, file) => total + index.children(file.id).length, 0),
		lines: files.reduce((total, file) => total + (file.lines ?? 0), 0),
		uses: ranked(uses),
		usedBy: ranked(usedBy),
	};
}

/** A small seeded random source: the same folder always gets the same building. */
function seededRandom(seed: string) {
	let state = 2166136261;
	for (const char of seed) state = Math.imul(state ^ char.codePointAt(0)!, 16777619) >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Which of the model's seven storeys each floor of a folder's tower uses, chosen from
 * the folder's id: every tower differs from its neighbours, never changes between
 * visits, and no two floors in a row look alike.
 */
export function floorTemplatesOf(folderId: string, floorCount: number): number[] {
	const next = seededRandom(folderId);
	const chosen: number[] = [];
	for (let at = 0; at < floorCount; at++) {
		let template = Math.floor(next() * FLOOR_TEMPLATES);
		if (template === chosen[at - 1]) template = (template + 1) % FLOOR_TEMPLATES;
		chosen.push(template);
	}
	return chosen;
}
