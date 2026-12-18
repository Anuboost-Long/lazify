import { roleOf, type FileRole } from "./atlas-building";
import type { AtlasIndex, AtlasNode, DistrictRole } from "./atlas-graph";
import { orderedChildren } from "./atlas-layout";

/** Which artifact stands for an item; purely visual, never a fact about the code. */
export type AssetKey =
	| "core"
	| "dock"
	| "component"
	| "service"
	| "imports"
	| "data"
	| "gateway"
	| "output"
	| "types"
	| "constants"
	| "state"
	| "hooks"
	| "effects"
	| "function"
	| "tests"
	| "slab";

/** `directory` and `file` are real; `collection` and `more` are virtual groups and say so. */
export type ItemKind = "directory" | "collection" | "file" | "more";

export type ItemRule = FileRole | "root-files" | "more-groups" | "range";

export interface BlueprintItem {
	/** A directory's or file's own node id, or `group:<scope>:<rule>` for a virtual group. */
	id: string;
	kind: ItemKind;
	/** The folder's or file's name; empty for a virtual group, which is named from its rule. */
	label: string;
	rule?: ItemRule;
	assetKey: AssetKey;
	/** Every file the item stands for, at any depth: counts are recursive. */
	fileIds: string[];
	/** The real folders an item holds: itself for a directory, the grouped ones for "more". */
	folderIds: string[];
	/** Files directly inside a directory, as against `fileIds.length`, which includes everything below. */
	directFiles: number;
	isVirtual: boolean;
	scopePath: string;
	/** The scope this item stands in: a folder's id, a virtual group's id, or null at the project root. */
	parentScopeId: string | null;
	/** What a virtual group holds, so entering it can show its contents; real folders and files are opened by id. */
	members?: BlueprintItem[];
}

/** What a blueprint shows for one folder (or the project root): a bounded set of items. */
export interface BlueprintScene {
	/** The open folder, or null at the project root. */
	scopeId: string | null;
	items: BlueprintItem[];
	/** Files in the scope; reconciles with the items' files. */
	fileCount: number;
}

/** Items on the canvas before the rest are gathered under "More groups". */
export const MAX_ITEMS = 9;
/** A scope with this many items or fewer shows its files one by one; beyond it, by collection. */
const INDIVIDUAL_LIMIT = 12;

const ROLE_ASSETS: Record<FileRole, AssetKey> = {
	components: "component",
	hooks: "hooks",
	services: "service",
	tests: "tests",
	types: "types",
	config: "constants",
	utilities: "function",
	data: "data",
	other: "slab",
};

const DISTRICT_ASSETS: Record<DistrictRole, AssetKey> = {
	ui: "component",
	api: "gateway",
	controllers: "gateway",
	services: "service",
	data: "data",
	unknown: "dock",
};

const bySizeThenName = (a: BlueprintItem, b: BlueprintItem) =>
	b.fileIds.length - a.fileIds.length || a.label.localeCompare(b.label) || a.id.localeCompare(b.id);

/** Splits a long list of items into at most `MAX_ITEMS` alphabetical ranges, each a group that opens onto its own part. */
function ranges(scopeId: string, scopePath: string, items: BlueprintItem[]): BlueprintItem[] {
	const sorted = [...items].sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
	const size = Math.ceil(sorted.length / MAX_ITEMS);
	return Array.from({ length: Math.ceil(sorted.length / size) }, (_, at): BlueprintItem => {
		const members = sorted.slice(at * size, (at + 1) * size);
		const letter = (item: BlueprintItem) => item.label.charAt(0).toUpperCase() || "#";
		const first = letter(members[0]);
		const last = letter(members.at(-1)!);
		return {
			id: `group:${scopeId}:range-${at}`,
			kind: "collection",
			label: first === last ? first : `${first}–${last}`,
			rule: "range",
			assetKey: "slab",
			fileIds: members.flatMap((item) => item.fileIds),
			folderIds: members.flatMap((item) => item.folderIds),
			directFiles: 0,
			isVirtual: true,
			scopePath,
			parentScopeId: scopeId,
			members,
		};
	});
}

/** Keeps the largest items and gathers the rest into one virtual "More groups" item, so no file is hidden. */
function bounded(scopeId: string | null, scopePath: string, items: BlueprintItem[]): BlueprintItem[] {
	if (items.length <= MAX_ITEMS) return items;
	const kept = new Set([...items].sort(bySizeThenName).slice(0, MAX_ITEMS - 1));
	const rest = items.filter((item) => !kept.has(item));
	const more: BlueprintItem = {
		id: `group:${scopeId ?? "root"}:more-groups`,
		kind: "more",
		label: "",
		rule: "more-groups",
		assetKey: "dock",
		fileIds: rest.flatMap((item) => item.fileIds),
		folderIds: rest.flatMap((item) => item.folderIds),
		directFiles: 0,
		isVirtual: true,
		scopePath,
		parentScopeId: scopeId,
		members: rest,
	};
	return [...items.filter((item) => kept.has(item)), more];
}

const directoryItem = (index: AtlasIndex, node: AtlasNode, assetKey: AssetKey): BlueprintItem => ({
	id: node.id,
	kind: "directory",
	label: node.name,
	assetKey,
	fileIds: index.filesIn(node.id).map((file) => file.id),
	folderIds: [node.id],
	directFiles: index.children(node.id).filter((child) => child.kind === "file").length,
	isVirtual: false,
	scopePath: node.path,
	parentScopeId: null,
});

const fileItem = (file: AtlasNode): BlueprintItem => ({
	id: file.id,
	kind: "file",
	label: file.name,
	assetKey: ROLE_ASSETS[roleOf(file.name)],
	fileIds: [file.id],
	folderIds: [],
	directFiles: 1,
	isVirtual: false,
	scopePath: file.path,
	parentScopeId: null,
});

/** A scope's direct files grouped by role, each group tagged virtual so it never passes for a folder. */
function collectionItems(scopeId: string, scopePath: string, files: AtlasNode[]): BlueprintItem[] {
	const byId = new Map(files.map((file) => [file.id, file]));
	const byRole = new Map<FileRole, string[]>();
	// By the file's own name: its folder's name would give every file in `services/` the same role.
	for (const file of files) byRole.set(roleOf(file.name), [...(byRole.get(roleOf(file.name)) ?? []), file.id]);
	return [...byRole].map(([role, fileIds]) => ({
		id: `group:${scopeId}:${role}`,
		kind: "collection",
		label: "",
		rule: role,
		assetKey: ROLE_ASSETS[role],
		fileIds,
		folderIds: [],
		directFiles: fileIds.length,
		isVirtual: true,
		scopePath,
		parentScopeId: null,
		members: fileIds.flatMap((id) => {
			const file = byId.get(id);
			return file ? [fileItem(file)] : [];
		}),
	}));
}

const scenes = new WeakMap<AtlasIndex, Map<string, BlueprintScene>>();
const virtualItems = new WeakMap<AtlasIndex, Map<string, BlueprintItem>>();

/** Remembers a scene's virtual groups, so entering one can find what it holds. */
function remember(index: AtlasIndex, items: BlueprintItem[]) {
	const known = virtualItems.get(index) ?? new Map<string, BlueprintItem>();
	for (const item of items) if (item.isVirtual) known.set(item.id, item);
	virtualItems.set(index, known);
}

/** A virtual group (a collection, a range, or "More groups") a blueprint has shown, or undefined. */
export const virtualItemOf = (index: AtlasIndex, id: string | null): BlueprintItem | undefined =>
	id ? virtualItems.get(index)?.get(id) : undefined;

/**
 * The blueprint of the project root (`scopeId` null: its top-level folders, and its
 * loose root files as one group), of one folder (its real subfolders, and its files one
 * by one when there are few, otherwise by role), or of a virtual group the user entered
 * (what it holds, or alphabetical ranges when that is more than fits). Bounded to
 * `MAX_ITEMS`; nothing is dropped, and every group can be entered.
 */
export function blueprintOf(index: AtlasIndex, scopeId: string | null): BlueprintScene {
	const key = scopeId ?? "";
	const cached = scenes.get(index)?.get(key);
	if (cached) return cached;

	let items: BlueprintItem[];
	let fileCount: number;
	const group = virtualItemOf(index, scopeId);
	if (group) {
		const members = group.members ?? group.fileIds.flatMap((id) => (index.node(id) ? [fileItem(index.node(id)!)] : []));
		items = members.length <= MAX_ITEMS ? members : ranges(group.id, group.scopePath, members);
		fileCount = group.fileIds.length;
	} else if (scopeId === null) {
		const roleOfDistrict = new Map(index.graph.districts.map((district) => [district.nodeId, district.role]));
		items = index.graph.districts.flatMap((district): BlueprintItem[] => {
			const node = index.node(district.nodeId);
			if (!node) return [];
			if (node.path !== ".")
				return [directoryItem(index, node, DISTRICT_ASSETS[roleOfDistrict.get(node.id) ?? "unknown"])];
			const files = index.filesIn(node.id);
			return [
				{
					id: `group:root:root-files`,
					kind: "collection",
					label: node.name,
					rule: "root-files",
					assetKey: "slab",
					fileIds: files.map((file) => file.id),
					folderIds: [],
					directFiles: files.length,
					isVirtual: true,
					scopePath: ".",
					parentScopeId: null,
					members: files.map(fileItem),
				},
			];
		});
		fileCount = items.reduce((total, item) => total + item.fileIds.length, 0);
		items = bounded(null, ".", items.sort(bySizeThenName));
	} else {
		const children = orderedChildren(index, scopeId);
		const folders = children.filter((node) => node.kind === "directory");
		const loose = children.filter((node) => node.kind === "file");
		const folderItems = folders.map((folder) => directoryItem(index, folder, "dock"));
		const path = index.node(scopeId)?.path ?? "";
		const fileItems =
			folders.length + loose.length <= INDIVIDUAL_LIMIT ? loose.map(fileItem) : collectionItems(scopeId, path, loose);
		fileCount = index.filesIn(scopeId).length;
		items = bounded(scopeId, path, [...folderItems, ...fileItems]);
	}
	items = items.map((item) => ({ ...item, parentScopeId: scopeId }));
	remember(index, items);
	const scene: BlueprintScene = { scopeId, items, fileCount };
	scenes.set(index, (scenes.get(index) ?? new Map()).set(key, scene));
	return scene;
}

/** The item of a scene that holds `nodeId` (an item itself, a file, or a folder inside one), or null. */
export function itemIdOf(index: AtlasIndex, scene: BlueprintScene, nodeId: string | null): string | null {
	if (!nodeId) return null;
	if (scene.items.some((item) => item.id === nodeId)) return nodeId;
	const file = index.fileOf(nodeId);
	if (file) return scene.items.find((item) => item.fileIds.includes(file.id))?.id ?? null;
	for (let node = index.node(nodeId); node; node = node.parentId ? index.node(node.parentId) : undefined) {
		const holder = scene.items.find((item) => item.folderIds.includes(node.id));
		if (holder) return holder.id;
	}
	return null;
}
