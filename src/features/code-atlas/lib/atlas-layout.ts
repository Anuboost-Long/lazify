import type { AtlasIndex, AtlasNode, DistrictRole } from "./atlas-graph";

export type Vec3 = [number, number, number];

/** A district's footprint on the platform, in world units. */
export const DISTRICT_SIZE = 11.6;

/** Spacing between file towers in a blueprint, and the strip around them where gates stand. */
/** Wide enough that neighbouring towers' names don't collide at the blueprint's opening zoom. */
const BLUEPRINT_CELL = 8;
const GATE_MARGIN = 4.5;

export interface DistrictStyle {
	color: string;
	icon: string;
	asset: "services_forge" | "controller_spire" | "api_terminal" | "component_arcade" | "database_vault";
}

/** Each role keeps the hue baked into its model, so labels, trims and towers agree with the building. */
export const DISTRICT_STYLES: Record<DistrictRole, DistrictStyle> = {
	ui: { color: "#c678ff", icon: "◇", asset: "component_arcade" },
	api: { color: "#42e8ff", icon: "⌁", asset: "api_terminal" },
	controllers: { color: "#53a0ff", icon: "♜", asset: "controller_spire" },
	services: { color: "#38ffb0", icon: "⌘", asset: "services_forge" },
	data: { color: "#ff6f61", icon: "⬡", asset: "database_vault" },
	unknown: { color: "#94a3b8", icon: "◌", asset: "controller_spire" },
};

/** Districts sit in city blocks on a grid. One block, including the space around a district: */
const BLOCK = 16;
/** At least three columns, more as districts grow, so the platform stays roughly square. */
const MIN_COLUMNS = 3;

/** Requests flow along the back row and down into storage; extra districts fill the free blocks. */
const ROLE_BLOCKS: Partial<Record<DistrictRole, [number, number]>> = {
	ui: [0, 0],
	api: [1, 0],
	controllers: [2, 0],
	data: [1, 1],
	services: [2, 1],
};

export interface TowerPlacement {
	id: string;
	/** Set when this tower stands for one file: a small building. */
	file?: AtlasNode;
	/** Set when it stands for a folder: a big building that opens a layer deeper. */
	folder?: AtlasNode;
	position: Vec3;
	footprint: number;
	height: number;
}

/**
 * One folder opened on its own: its subfolders as big buildings, its files as
 * small ones, and a gate for every place outside it that it talks to.
 */
export interface BlueprintLayout {
	towers: TowerPlacement[];
	/** Where each direct child (subfolder or file) stands. */
	positions: Map<string, Vec3>;
	/**
	 * Keyed by another district's id, on the edge facing it in the world, or by
	 * the parent folder's id, on the back edge, for links that stay in the district.
	 */
	gates: Map<string, Vec3>;
	/** Half the blueprint platform's width. */
	bounds: number;
}

export interface WorldLayout {
	districts: Map<string, Vec3>;
	/** A folder's blueprint, laid out the first time it's asked for. */
	blueprint: (folderId: string) => BlueprintLayout | undefined;
	bounds: number;
}

const byName = (a: AtlasNode, b: AtlasNode) =>
	a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });

/** A folder's children the way a file tree lists them: subfolders first, then files, each A to Z. */
export function orderedChildren(index: AtlasIndex, folderId: string): AtlasNode[] {
	const children = index.children(folderId);
	return [
		...children.filter((node) => node.kind === "directory").sort(byName),
		...children.filter((node) => node.kind === "file").sort(byName),
	];
}

function towerGrid(index: AtlasIndex, folderId: string): TowerPlacement[] {
	const items = orderedChildren(index, folderId);
	const count = items.length;
	const columns = Math.max(1, Math.ceil(Math.sqrt(count)));
	const origin = -((columns - 1) * BLUEPRINT_CELL) / 2;

	// Lots in the order a reader meets them on screen: the isometric camera puts
	// x + z down the screen and x - z across it, so a plain row-by-row fill would
	// read diagonally. Ranking the lots this way makes the city read A to Z.
	const lots = Array.from({ length: count }, (_, slot): Vec3 => [
		origin + (slot % columns) * BLUEPRINT_CELL,
		0,
		origin + Math.floor(slot / columns) * BLUEPRINT_CELL,
	]).sort((a, b) => a[0] + a[2] - (b[0] + b[2]) || a[0] - a[2] - (b[0] - b[2]));
	const place = (slot: number) => lots[slot];

	return items.map((node, slot) => {
		if (node.kind === "directory") {
			const inside = index.filesIn(node.id).length;
			return {
				id: node.id,
				folder: node,
				position: place(slot),
				footprint: 5.8,
				height: 2 + Math.min(inside, 60) / 8,
			};
		}
		const lines = Math.max(0, ...index.children(node.id).map((symbol) => symbol.endLine ?? 0));
		return {
			id: node.id,
			file: node,
			position: place(slot),
			footprint: 2.6,
			height: 1.2 + Math.min(lines, 84) / 16,
		};
	});
}

/** A gate on the blueprint's edge, pointing the way `dx, dz` leads; nudged along the edge if one already stands there. */
function placeGate(gates: Map<string, Vec3>, bounds: number, dx: number, dz: number): Vec3 {
	const scale = (bounds - 1.5) / Math.max(Math.abs(dx), Math.abs(dz), 0.001);
	let gate: Vec3 = [dx * scale, 0, dz * scale];
	while ([...gates.values()].some(([x, , z]) => Math.hypot(x - gate[0], z - gate[2]) < 3.5)) {
		gate = Math.abs(dx) >= Math.abs(dz) ? [gate[0], 0, gate[2] + 3.5] : [gate[0] + 3.5, 0, gate[2]];
	}
	return gate;
}

function blueprintLayout(index: AtlasIndex, folderId: string, districts: Map<string, Vec3>): BlueprintLayout {
	const towers = towerGrid(index, folderId);
	const columns = Math.ceil(Math.sqrt(towers.length || 1));
	const bounds = (columns * BLUEPRINT_CELL) / 2 + GATE_MARGIN;
	const district = index.districtOf(folderId)?.nodeId ?? folderId;
	const here = districts.get(district) ?? [0, 0, 0];
	const children = new Set(towers.map((tower) => tower.id));
	const outside = new Set(
		index
			.sceneLinks(folderId)
			.flatMap((link) => [link.from, link.to])
			.filter((id) => !children.has(id) && !id.endsWith("#more")),
	);

	const gates = new Map<string, Vec3>();
	for (const id of [...outside].sort((a, b) => a.localeCompare(b))) {
		const there = districts.get(id);
		// The parent folder sits behind: its gate is on the back edge.
		const [dx, dz] = there ? [there[0] - here[0], there[2] - here[2]] : [-1, -1];
		gates.set(id, placeGate(gates, bounds, dx, dz));
	}

	const positions = new Map(towers.map((tower) => [tower.id, tower.position] as const));
	return { towers, positions, gates, bounds };
}

export function layoutWorld(index: AtlasIndex): WorldLayout {
	const columns = Math.max(MIN_COLUMNS, Math.ceil(Math.sqrt(index.graph.districts.length)));
	const taken = new Set<string>();
	const blocks = new Map<string, [number, number]>();
	const roleTaken = new Set<DistrictRole>();
	for (const district of index.graph.districts) {
		const block = ROLE_BLOCKS[district.role];
		if (!block || roleTaken.has(district.role)) continue;
		roleTaken.add(district.role);
		blocks.set(district.nodeId, block);
		taken.add(block.join(":"));
	}
	let free = 0;
	for (const district of index.graph.districts) {
		if (blocks.has(district.nodeId)) continue;
		while (taken.has(`${free % columns}:${Math.floor(free / columns)}`)) free++;
		const block: [number, number] = [free % columns, Math.floor(free / columns)];
		taken.add(block.join(":"));
		blocks.set(district.nodeId, block);
	}

	const rows = Math.max(1, ...[...blocks.values()].map(([, row]) => row + 1));
	const across = (columns * BLOCK) / 2;
	const down = (rows * BLOCK) / 2;
	const districts = new Map<string, Vec3>(
		[...blocks].map(([id, [column, row]]) => [id, [(column + 0.5) * BLOCK - across, 0, (row + 0.5) * BLOCK - down]]),
	);

	const blueprints = new Map<string, BlueprintLayout>();
	const blueprint = (folderId: string) => {
		if (index.node(folderId)?.kind !== "directory") return undefined;
		const laid = blueprints.get(folderId) ?? blueprintLayout(index, folderId, districts);
		blueprints.set(folderId, laid);
		return laid;
	};
	return { districts, blueprint, bounds: Math.max(across, down) + 2.5 };
}

/**
 * Where a node stands in the scene being shown: on the world, its district; in a
 * blueprint, its file's tower, or the gate of the district it lives in when that's
 * another one.
 */
export function positionOf(
	index: AtlasIndex,
	layout: WorldLayout,
	nodeId: string,
	scene: string | null,
): Vec3 | undefined {
	const district = index.districtOf(nodeId);
	if (!district) return undefined;
	if (!scene) return layout.districts.get(district.nodeId);
	const blueprint = layout.blueprint(scene);
	if (!blueprint) return undefined;
	const child = index.childUnder(nodeId, scene);
	if (child) return blueprint.positions.get(child);
	const sameDistrict = district.nodeId === index.districtOf(scene)?.nodeId;
	const gate = sameDistrict ? index.node(scene)?.parentId : district.nodeId;
	return gate ? blueprint.gates.get(gate) : undefined;
}
