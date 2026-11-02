import { describe, expect, it } from "vitest";

import { indexGraph, type AtlasGraph, type AtlasNode } from "@/features/code-atlas/lib/atlas-graph";
import { layoutWorld } from "@/features/code-atlas/lib/atlas-layout";
import { createAtlasReducer, initialView } from "@/features/code-atlas/lib/atlas-navigation";
import { blueprintOf, itemIdOf, MAX_ITEMS, virtualItemOf } from "@/features/code-atlas/lib/blueprint-model";
import { sampleProject } from "@/features/code-atlas/lib/sample-project";

const sample = indexGraph(sampleProject);

/** A folder `src/big` with `folders` subfolders of `perFolder` files, and `loose` files of mixed roles. */
function bigGraph(folders: number, perFolder: number, loose: string[]): AtlasGraph {
	const nodes: AtlasNode[] = [{ id: "dir:big", kind: "directory", name: "big", path: "big", parentId: null }];
	for (let folder = 0; folder < folders; folder++) {
		nodes.push({
			id: `dir:big/d${folder}`,
			kind: "directory",
			name: `d${folder}`,
			path: `big/d${folder}`,
			parentId: "dir:big",
		});
		for (let at = 0; at < perFolder; at++)
			nodes.push({
				id: `file:big/d${folder}/f${at}.ts`,
				kind: "file",
				name: `f${at}.ts`,
				path: `big/d${folder}/f${at}.ts`,
				parentId: `dir:big/d${folder}`,
			});
	}
	for (const name of loose)
		nodes.push({ id: `file:big/${name}`, kind: "file", name, path: `big/${name}`, parentId: "dir:big" });
	return {
		project: { name: "big", simulated: true },
		nodes,
		edges: [],
		districts: [{ nodeId: "dir:big", role: "services", description: "" }],
		journeys: [],
	};
}

const filesOf = (items: { fileIds: string[] }[]) => items.flatMap((item) => item.fileIds);

describe("root blueprint", () => {
	it("has one item per top-level folder, with real counts and roles from the metadata", () => {
		const root = blueprintOf(sample, null);
		expect(root.items.map((item) => [item.label, item.kind, item.assetKey, item.fileIds.length]).sort()).toEqual([
			["API Gateway", "directory", "gateway", 3],
			["Controllers", "directory", "gateway", 2],
			["Data", "directory", "data", 3],
			["Services", "directory", "service", 8],
			["UI", "directory", "component", 3],
		]);
		expect(root.items.every((item) => !item.isVirtual)).toBe(true);
		expect(root.fileCount).toBe(19);
	});

	it("shows the same items in the same order every time, biggest first", () => {
		expect(blueprintOf(sample, null)).toBe(blueprintOf(sample, null));
		const sizes = blueprintOf(sample, null).items.map((item) => item.fileIds.length);
		expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
	});

	it("groups loose root files as one virtual collection, never a folder", () => {
		const graph: AtlasGraph = {
			project: { name: "shop", simulated: true },
			nodes: [
				{ id: "dir:.", kind: "directory", name: "shop", path: ".", parentId: null },
				{ id: "file:main.ts", kind: "file", name: "main.ts", path: "main.ts", parentId: "dir:." },
				{ id: "dir:api", kind: "directory", name: "Api", path: "api", parentId: null },
				{ id: "file:api/a.ts", kind: "file", name: "a.ts", path: "api/a.ts", parentId: "dir:api" },
			],
			edges: [],
			districts: [
				{ nodeId: "dir:.", role: "unknown", description: "" },
				{ nodeId: "dir:api", role: "api", description: "" },
			],
			journeys: [],
		};
		const root = blueprintOf(indexGraph(graph), null);
		const rootFiles = root.items.find((item) => item.rule === "root-files");
		expect(rootFiles).toMatchObject({ kind: "collection", isVirtual: true, label: "shop" });
		expect(rootFiles?.fileIds).toEqual(["file:main.ts"]);
	});

	it("keeps the root bounded however many top-level folders there are, and loses no file", () => {
		const nodes: AtlasNode[] = [];
		const districts: AtlasGraph["districts"] = [];
		for (let folder = 0; folder < 30; folder++) {
			nodes.push({ id: `dir:f${folder}`, kind: "directory", name: `f${folder}`, path: `f${folder}`, parentId: null });
			nodes.push({
				id: `file:f${folder}/a.ts`,
				kind: "file",
				name: "a.ts",
				path: `f${folder}/a.ts`,
				parentId: `dir:f${folder}`,
			});
			districts.push({ nodeId: `dir:f${folder}`, role: "unknown", description: "" });
		}
		const wide = indexGraph({ project: { name: "wide", simulated: true }, nodes, edges: [], districts, journeys: [] });
		const root = blueprintOf(wide, null);
		expect(root.items).toHaveLength(MAX_ITEMS);
		const more = root.items.at(-1);
		expect(more).toMatchObject({ kind: "more", isVirtual: true });
		expect(more?.folderIds).toHaveLength(30 - (MAX_ITEMS - 1));
		expect(filesOf(root.items).sort()).toEqual(
			wide.graph.nodes
				.filter((node) => node.kind === "file")
				.map((node) => node.id)
				.sort(),
		);
	});
});

describe("folder blueprint", () => {
	it("shows a small folder's files one by one, as real files", () => {
		const services = blueprintOf(sample, "dir:src/services");
		expect(services.items).toHaveLength(8);
		expect(services.items.every((item) => item.kind === "file" && !item.isVirtual)).toBe(true);
	});

	it("keeps real subfolders first-class and groups direct files by role once there are many", () => {
		const loose = [
			"a.test.ts",
			"b.test.ts",
			"C.tsx",
			"D.tsx",
			"useX.ts",
			"util.ts",
			"types.d.ts",
			"x.ts",
			"y.ts",
			"z.ts",
			"w.ts",
		];
		const index = indexGraph(bigGraph(3, 2, loose));
		const scene = blueprintOf(index, "dir:big");
		const directories = scene.items.filter((item) => item.kind === "directory");
		expect(directories.map((item) => item.label)).toEqual(["d0", "d1", "d2"]);
		const collections = scene.items.filter((item) => item.kind === "collection");
		expect(collections.length).toBeGreaterThan(1);
		expect(collections.every((item) => item.isVirtual && item.label === "")).toBe(true);
		expect(filesOf(scene.items).sort()).toEqual(
			index
				.filesIn("dir:big")
				.map((file) => file.id)
				.sort(),
		);
	});

	it("never exceeds the item budget and puts every file on exactly one item, at 1,000+ files", () => {
		const index = indexGraph(bigGraph(40, 30, ["a.ts", "b.ts"]));
		expect(index.filesIn("dir:big").length).toBeGreaterThan(1000);
		const scene = blueprintOf(index, "dir:big");
		expect(scene.items.length).toBeLessThanOrEqual(MAX_ITEMS);
		const placed = filesOf(scene.items);
		expect(new Set(placed).size).toBe(placed.length);
		expect(placed.sort()).toEqual(
			index
				.filesIn("dir:big")
				.map((file) => file.id)
				.sort(),
		);
		expect(scene.fileCount).toBe(placed.length);
	});

	it("counts a directory's files recursively and says how many are directly inside it", () => {
		const index = indexGraph(bigGraph(2, 3, []));
		const item = blueprintOf(index, "dir:big").items[0];
		expect(item.fileIds).toHaveLength(3);
		expect(item.directFiles).toBe(3);
	});

	it("finds the item a file, folder or item id belongs to", () => {
		const index = indexGraph(bigGraph(40, 3, []));
		const scene = blueprintOf(index, "dir:big");
		const more = scene.items.at(-1)!;
		expect(itemIdOf(index, scene, more.id)).toBe(more.id);
		expect(itemIdOf(index, scene, index.filesIn(more.folderIds[0])[0].id)).toBe(more.id);
		expect(itemIdOf(index, scene, more.folderIds[0])).toBe(more.id);
		expect(itemIdOf(index, scene, null)).toBeNull();
	});
});

describe("entering a virtual group", () => {
	it('opens "More groups" onto the groups it holds, and every file is still on one item', () => {
		const index = indexGraph(bigGraph(14, 2, []));
		const root = blueprintOf(index, "dir:big");
		const more = root.items.at(-1)!;
		expect(more.kind).toBe("more");
		expect(virtualItemOf(index, more.id)).toBe(more);
		const inside = blueprintOf(index, more.id);
		expect(inside.items).toHaveLength(14 - (MAX_ITEMS - 1));
		expect(inside.items.every((item) => item.kind === "directory")).toBe(true);
		expect(inside.items.every((item) => item.parentScopeId === more.id)).toBe(true);
		expect(filesOf(inside.items).sort()).toEqual([...more.fileIds].sort());
	});

	it("splits a group too big for nine artifacts into alphabetical ranges, level by level, losing no file", () => {
		const loose = Array.from({ length: 200 }, (_, at) => `f${String(at).padStart(3, "0")}.ts`);
		const index = indexGraph(bigGraph(0, 0, loose));
		const top = blueprintOf(index, "dir:big");
		const other = top.items.find((item) => item.kind === "collection" && item.fileIds.length > MAX_ITEMS)!;
		expect(other).toBeDefined();
		const level = blueprintOf(index, other.id);
		expect(level.items.length).toBeLessThanOrEqual(MAX_ITEMS);
		expect(level.items.every((item) => item.rule === "range")).toBe(true);
		expect(filesOf(level.items).sort()).toEqual([...other.fileIds].sort());
		const range = level.items[0];
		const deeper = blueprintOf(index, range.id);
		expect(deeper.items.length).toBeLessThanOrEqual(MAX_ITEMS);
		expect(filesOf(deeper.items).sort()).toEqual([...range.fileIds].sort());
	});

	it("goes in with open and out with Back, to where it came from", () => {
		const index = indexGraph(bigGraph(14, 2, []));
		const layout = layoutWorld(index);
		const reduce = createAtlasReducer(index, layout, { blueprint: true });
		const folder = reduce(initialView(layout, true), { type: "open", id: "dir:big" });
		const more = blueprintOf(index, "dir:big").items.at(-1)!;
		const inside = reduce(folder, { type: "open", id: more.id });
		expect(inside).toMatchObject({ sceneId: more.id, selectedId: more.id });
		const file = reduce(inside, { type: "open", id: more.fileIds[0] });
		expect(file).toMatchObject({ sceneId: more.id, studio: true });
		expect(reduce(file, { type: "back" })).toMatchObject({ sceneId: more.id, studio: false });
		const out = reduce(inside, { type: "up" });
		expect(out).toMatchObject({ sceneId: "dir:big", selectedId: more.id });
		expect(reduce(inside, { type: "back" }).sceneId).toBe("dir:big");
	});

	it("returns to the group a folder was opened from, not to the folder's own parent", () => {
		const index = indexGraph(bigGraph(14, 2, []));
		const layout = layoutWorld(index);
		const reduce = createAtlasReducer(index, layout, { blueprint: true });
		const folder = reduce(initialView(layout, true), { type: "open", id: "dir:big" });
		const more = blueprintOf(index, "dir:big").items.at(-1)!;
		const inGroup = reduce(folder, { type: "open", id: more.id });
		const hidden = more.folderIds[0];
		const inHidden = reduce(inGroup, { type: "open", id: hidden });
		expect(inHidden).toMatchObject({ sceneId: hidden, via: more.id });
		expect(reduce(inHidden, { type: "up" })).toMatchObject({ sceneId: more.id, selectedId: hidden });
		expect(reduce(reduce(inHidden, { type: "up" }), { type: "up" }).sceneId).toBe("dir:big");
	});
});
