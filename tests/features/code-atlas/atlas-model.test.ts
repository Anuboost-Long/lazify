import { describe, expect, it } from "vitest";

import {
	buildingCamera,
	buildingOf,
	FLOOR_TEMPLATES,
	floorIdOf,
	floorTemplatesOf,
	MAX_FLOORS,
	scopeStats,
} from "@/features/code-atlas/lib/atlas-building";
import { indexGraph, type AtlasGraph, type AtlasNode } from "@/features/code-atlas/lib/atlas-graph";
import { layoutWorld, positionOf } from "@/features/code-atlas/lib/atlas-layout";
import {
	BLUEPRINT_SPAN,
	createAtlasReducer,
	initialView,
	type AtlasAction,
	type AtlasView,
} from "@/features/code-atlas/lib/atlas-navigation";
import { sampleProject } from "@/features/code-atlas/lib/sample-project";

const index = indexGraph(sampleProject);
const layout = layoutWorld(index);
const reduce = createAtlasReducer(index, layout);
const run = (...actions: AtlasAction[]) => actions.reduce<AtlasView>(reduce, initialView(layout));

const SERVICES = "dir:src/services";
const QUOTE_SERVICE = "file:src/services/QuoteService.ts";

describe("sample project", () => {
	it("gives every verified relationship source evidence", () => {
		const unbacked = sampleProject.edges.filter(
			(edge) => edge.kind !== "contains" && edge.confidence === "verified" && !edge.evidence,
		);
		expect(unbacked).toEqual([]);
	});

	it("only connects nodes that exist", () => {
		const ids = new Set(sampleProject.nodes.map((node) => node.id));
		const dangling = sampleProject.edges.filter((edge) => !ids.has(edge.from) || !ids.has(edge.to));
		expect(dangling.map((edge) => edge.id)).toEqual([]);
	});

	it("is marked as simulated, so the UI labels it", () => {
		expect(sampleProject.project.simulated).toBe(true);
	});
});

describe("indexGraph", () => {
	it("links a folder's children to each other, and to other districts where they leave it", () => {
		const links = index.sceneLinks(SERVICES);
		expect(links).toContainEqual({
			from: QUOTE_SERVICE,
			to: "file:src/services/PricingRules.ts",
			count: 2,
			confidence: "verified",
		});
		expect(links).toContainEqual(expect.objectContaining({ from: QUOTE_SERVICE, to: "dir:src/data" }));
		expect(links.every((link) => link.from !== link.to)).toBe(true);
	});

	it("finds the file and district a symbol lives in", () => {
		const symbol = "sym:src/services/PricingRules.ts#PricingRules.price";
		expect(index.fileOf(symbol)?.id).toBe("file:src/services/PricingRules.ts");
		expect(index.districtOf(symbol)?.role).toBe("services");
	});

	it("aggregates cross-district edges into one link per direction, keeping the weakest confidence", () => {
		const uiToApi = index.districtLinks.find((link) => link.from === "dir:src/ui" && link.to === "dir:src/api");
		expect(uiToApi).toEqual({ from: "dir:src/ui", to: "dir:src/api", count: 1, confidence: "inferred" });
		expect(index.districtLinks.every((link) => link.from !== link.to)).toBe(true);
	});

	it("returns a journey's hops in order, with the inferred hop kept inferred", () => {
		const steps = index.journeySteps("journey:post-quote");
		expect(steps.map((step) => step.from.name)).toEqual([
			"POST /quote",
			"QuoteController.create",
			"QuoteController.create",
			"QuoteService.createQuote",
			"PricingRules.price",
			"QuoteService.createQuote",
			"QuoteRepository.save",
		]);
		expect(steps.filter((step) => step.edge.confidence === "inferred").map((step) => step.to.name)).toEqual([
			"DiscountPolicy.apply",
		]);
	});

	it("ranks name prefixes first and never returns plain folders", () => {
		const results = index.search("quote");
		expect(results[0].name.toLowerCase().startsWith("quote")).toBe(true);
		expect(results.every((node) => node.kind !== "directory")).toBe(true);
		expect(index.search("   ")).toEqual([]);
	});
});

describe("layoutWorld", () => {
	it("is deterministic", () => {
		const again = layoutWorld(indexGraph(sampleProject));
		expect([...again.districts]).toEqual([...layout.districts]);
		for (const { nodeId } of sampleProject.districts) {
			expect(again.blueprint(nodeId)?.positions).toEqual(layout.blueprint(nodeId)?.positions);
			expect(again.blueprint(nodeId)?.gates).toEqual(layout.blueprint(nodeId)?.gates);
		}
	});

	it("keeps every tower and gate on its blueprint, with gates clear of each other", () => {
		for (const blueprint of sampleProject.districts.flatMap(({ nodeId }) => layout.blueprint(nodeId) ?? [])) {
			for (const tower of blueprint.towers) {
				expect(Math.abs(tower.position[0]) + tower.footprint / 2).toBeLessThan(blueprint.bounds);
				expect(Math.abs(tower.position[2]) + tower.footprint / 2).toBeLessThan(blueprint.bounds);
			}
			const gates = [...blueprint.gates.values()];
			for (const [at, gate] of gates.entries()) {
				expect(Math.max(Math.abs(gate[0]), Math.abs(gate[2]))).toBeLessThan(blueprint.bounds);
				for (const other of gates.slice(at + 1))
					expect(Math.hypot(gate[0] - other[0], gate[2] - other[2])).toBeGreaterThan(3);
			}
		}
	});

	it("gives a blueprint one gate per district it talks to, on the side that district lies", () => {
		const services = layout.blueprint(SERVICES);
		expect([...(services?.gates.keys() ?? [])].sort()).toEqual(["dir:src/controllers", "dir:src/data"]);
		// The gate sits on the side of the blueprint that faces Data in the world.
		const dataX = (layout.districts.get("dir:src/data")?.[0] ?? 0) - (layout.districts.get(SERVICES)?.[0] ?? 0);
		expect(Math.sign(services?.gates.get("dir:src/data")?.[0] ?? 0)).toBe(Math.sign(dataX));
	});

	it("places another district's file at that district's gate", () => {
		expect(positionOf(index, layout, "file:src/data/db.ts", SERVICES)).toEqual(
			layout.blueprint(SERVICES)?.gates.get("dir:src/data"),
		);
		expect(positionOf(index, layout, QUOTE_SERVICE, null)).toEqual(layout.districts.get(SERVICES));
	});

	it("gives every file its own tower, however many a folder holds", () => {
		const files: AtlasNode[] = Array.from({ length: 60 }, (_, at) => ({
			id: `file:src/big/f${String(at).padStart(2, "0")}.ts`,
			kind: "file",
			name: `f${at}.ts`,
			path: `src/big/f${String(at).padStart(2, "0")}.ts`,
			parentId: "dir:src/big",
		}));
		const big: AtlasGraph = {
			project: { name: "big", simulated: true },
			nodes: [{ id: "dir:src/big", kind: "directory", name: "Big", path: "src/big", parentId: null }, ...files],
			edges: [],
			districts: [{ nodeId: "dir:src/big", role: "services", description: "" }],
			journeys: [],
		};
		const bigIndex = indexGraph(big);
		const bigLayout = layoutWorld(bigIndex);
		const towers = bigLayout.blueprint("dir:src/big")?.towers ?? [];
		expect(towers).toHaveLength(60);
		expect(positionOf(bigIndex, bigLayout, files[59].id, "dir:src/big")).toEqual(towers.at(-1)?.position);
	});
});

describe("navigation", () => {
	it("selects without moving the camera", () => {
		const view = run({ type: "select", id: SERVICES });
		expect(view.selectedId).toBe(SERVICES);
		expect(view.camera.nonce).toBe(0);
	});

	it("enters a district and frames its building", () => {
		const view = run({ type: "open", id: SERVICES });
		expect(view.sceneId).toBe(SERVICES);
		expect(view.camera).toMatchObject({ kind: "fly", ...buildingCamera(buildingOf(index, SERVICES)), nonce: 1 });
	});

	it("leaves a district for the world in one step, from any selection", () => {
		const view = run({ type: "open", id: SERVICES }, { type: "select", id: QUOTE_SERVICE }, { type: "up" });
		expect(view).toMatchObject({ sceneId: null, selectedId: SERVICES });
	});

	it("returns the camera to where it was over the world when leaving a district", () => {
		const world = { x: 12, z: -7, span: 30 };
		const view = run({ type: "open", id: SERVICES }, { type: "up", world });
		expect(view.camera).toMatchObject({ kind: "fly", target: [12, 0, -7], span: 30 });
	});

	it("opens a file as a blueprint, and Back returns to its building with the floor and file still selected", () => {
		const inStudio = run({ type: "open", id: QUOTE_SERVICE });
		expect(inStudio).toMatchObject({ sceneId: SERVICES, selectedId: QUOTE_SERVICE, studio: true });
		const back = reduce(inStudio, { type: "back" });
		expect(back).toMatchObject({ sceneId: SERVICES, selectedId: QUOTE_SERVICE, studio: false });
		expect(back.camera).toMatchObject({ kind: "fly", ...buildingCamera(buildingOf(index, SERVICES)) });
	});

	it("keeps the studio on only while a file is selected", () => {
		const inStudio = run({ type: "open", id: QUOTE_SERVICE });
		expect(reduce(inStudio, { type: "select", id: "file:src/services/PricingRules.ts" }).studio).toBe(true);
		expect(reduce(inStudio, { type: "select", id: SERVICES }).studio).toBe(false);
		expect(reduce(inStudio, { type: "select", id: null }).studio).toBe(false);
		expect(reduce(inStudio, { type: "up" }).studio).toBe(false);
		expect(reduce(inStudio, { type: "world" }).studio).toBe(false);
		expect(reduce(inStudio, { type: "journey", id: sampleProject.journeys[0].id }).studio).toBe(false);
	});

	it("frames every blueprint scope the same way, as one board", () => {
		const blueprintReduce = createAtlasReducer(index, layout, { blueprint: true });
		const start = initialView(layout, true);
		expect(start.camera).toMatchObject({ kind: "fly", target: [0, 0, 0], span: BLUEPRINT_SPAN });
		const folder = blueprintReduce(start, { type: "open", id: SERVICES });
		expect(folder.camera).toMatchObject({ target: [0, 0, 0], span: BLUEPRINT_SPAN });
		const file = blueprintReduce(folder, { type: "open", id: QUOTE_SERVICE });
		expect(file).toMatchObject({ studio: true, camera: { target: [0, 0, 0], span: BLUEPRINT_SPAN } });
		expect(blueprintReduce(file, { type: "back" }).camera).toMatchObject({ span: BLUEPRINT_SPAN });
	});

	it("opening a symbol lands on its file, inside its district", () => {
		const view = run({ type: "open", id: "sym:src/services/QuoteService.ts#QuoteService.createQuote" });
		expect(view).toMatchObject({ sceneId: SERVICES, selectedId: QUOTE_SERVICE });
	});

	it("steps back out one level at a time", () => {
		const inside = run({ type: "open", id: QUOTE_SERVICE }, { type: "back" });
		const districtSelected = reduce(inside, { type: "back" });
		expect(districtSelected).toMatchObject({ sceneId: SERVICES, selectedId: SERVICES });
		const world = reduce(districtSelected, { type: "back" });
		expect(world).toMatchObject({ sceneId: null, selectedId: SERVICES });
		expect(reduce(world, { type: "back" }).selectedId).toBeNull();
	});

	it("walks a journey through the districts it passes", () => {
		const start = run({ type: "journey", id: "journey:post-quote" });
		expect(start).toMatchObject({ journeyId: "journey:post-quote", step: 0, sceneId: "dir:src/api" });
		const last = reduce(start, { type: "step", to: 6 });
		expect(last).toMatchObject({ step: 6, sceneId: "dir:src/data", selectedId: "file:src/data/QuoteRepository.ts" });
		expect(reduce(last, { type: "step", to: 7 })).toBe(last);
		expect(reduce(last, { type: "back" })).toMatchObject({ journeyId: null, sceneId: "dir:src/data" });
	});

	it("ignores ids it doesn't know", () => {
		const view = initialView(layout);
		expect(reduce(view, { type: "open", id: "file:nowhere.ts" })).toBe(view);
	});
});

describe("building", () => {
	const wideGraph = (folders: number, filesPerFolder: number, loose = 0): AtlasGraph => {
		const nodes: AtlasNode[] = [
			{ id: "dir:src/wide", kind: "directory", name: "Wide", path: "src/wide", parentId: null },
		];
		for (let folder = 0; folder < folders; folder++) {
			nodes.push({
				id: `dir:src/wide/d${folder}`,
				kind: "directory",
				name: `d${folder}`,
				path: `src/wide/d${folder}`,
				parentId: "dir:src/wide",
			});
			for (let at = 0; at < filesPerFolder + folder; at++)
				nodes.push({
					id: `file:src/wide/d${folder}/f${at}.ts`,
					kind: "file",
					name: `f${at}.ts`,
					path: `src/wide/d${folder}/f${at}.ts`,
					parentId: `dir:src/wide/d${folder}`,
				});
		}
		for (let at = 0; at < loose; at++)
			nodes.push({
				id: `file:src/wide/loose${at}.ts`,
				kind: "file",
				name: `loose${at}.ts`,
				path: `src/wide/loose${at}.ts`,
				parentId: "dir:src/wide",
			});
		return {
			project: { name: "wide", simulated: true },
			nodes,
			edges: [],
			districts: [{ nodeId: "dir:src/wide", role: "ui", description: "" }],
			journeys: [],
		};
	};
	const placedFiles = (wide: ReturnType<typeof indexGraph>) => {
		const building = buildingOf(wide, "dir:src/wide");
		return [...building.floors.flatMap((floor) => floor.fileIds), ...building.lobbyFileIds];
	};

	it("shows a small folder as one floor, not fake floors", () => {
		expect(buildingOf(index, SERVICES).floors).toEqual([]);
	});

	it("makes a floor of each real subfolder when there are few, marked as folders", () => {
		const building = buildingOf(indexGraph(wideGraph(4, 3)), "dir:src/wide");
		expect(building.floors.map((floor) => [floor.level, floor.groupKind, floor.name])).toEqual([
			[1, "directory", "d0"],
			[2, "directory", "d1"],
			[3, "directory", "d2"],
			[4, "directory", "d3"],
		]);
	});

	it("caps the floors and gathers the smaller folders on one semantic floor, losing no file", () => {
		const wide = indexGraph(wideGraph(40, 2, 5));
		const building = buildingOf(wide, "dir:src/wide");
		expect(building.floors).toHaveLength(MAX_FLOORS);
		const more = building.floors.at(-1);
		expect(more).toMatchObject({ groupKind: "semantic", rule: "more-folders" });
		expect(more?.folderIds).toHaveLength(40 - (MAX_FLOORS - 1));
		const placed = placedFiles(wide);
		expect(new Set(placed).size).toBe(placed.length);
		expect([...placed].sort()).toEqual(
			wide
				.filesIn("dir:src/wide")
				.map((file) => file.id)
				.sort(),
		);
		expect(building.lobbyFileIds).toHaveLength(5);
	});

	it("keeps the height bounded however many files there are", () => {
		const small = buildingOf(indexGraph(wideGraph(40, 2)), "dir:src/wide").height;
		const huge = buildingOf(indexGraph(wideGraph(40, 60)), "dir:src/wide").height;
		expect(huge).toBe(small);
	});

	it("splits a big flat folder by file role, and keeps every file", () => {
		const names = [
			"a.test.ts",
			"b.test.ts",
			"useA.ts",
			"useB.ts",
			"C.tsx",
			"D.tsx",
			"types.d.ts",
			"x.ts",
			"y.ts",
			"z.ts",
		];
		const flat: AtlasGraph = {
			project: { name: "flat", simulated: true },
			nodes: [
				{ id: "dir:src/flat", kind: "directory", name: "Flat", path: "src/flat", parentId: null },
				...names.map((name): AtlasNode => ({
					id: `file:src/flat/${name}`,
					kind: "file",
					name,
					path: `src/flat/${name}`,
					parentId: "dir:src/flat",
				})),
			],
			edges: [],
			districts: [{ nodeId: "dir:src/flat", role: "ui", description: "" }],
			journeys: [],
		};
		const flatIndex = indexGraph(flat);
		const building = buildingOf(flatIndex, "dir:src/flat");
		expect(building.floors.every((floor) => floor.groupKind === "semantic")).toBe(true);
		expect(building.floors.map((floor) => floor.rule)).toEqual(
			expect.arrayContaining(["tests", "hooks", "components"]),
		);
		expect(building.floors.flatMap((floor) => floor.fileIds).sort()).toEqual(
			flatIndex
				.filesIn("dir:src/flat")
				.map((file) => file.id)
				.sort(),
		);
	});

	it("finds the floor a file or a hidden folder is on", () => {
		const wide = indexGraph(wideGraph(40, 2));
		const building = buildingOf(wide, "dir:src/wide");
		const more = building.floors.at(-1)?.id;
		const hidden = building.floors.at(-1)?.folderIds[0] ?? "";
		expect(floorIdOf(wide, building, hidden)).toBe(more);
		const file = wide.filesIn(hidden)[0];
		expect(floorIdOf(wide, building, file.id)).toBe(more);
		expect(floorIdOf(wide, building, "dir:src/wide")).toBeNull();
	});

	it("picks a tower's storeys from its folder: stable, different per folder, no two alike in a row", () => {
		expect(floorTemplatesOf(SERVICES, 6)).toEqual(floorTemplatesOf(SERVICES, 6));
		expect(floorTemplatesOf(SERVICES, 6)).not.toEqual(floorTemplatesOf("dir:src/data", 6));
		const storeys = floorTemplatesOf(SERVICES, 40);
		expect(storeys).toHaveLength(40);
		expect(storeys.every((storey, at) => storey !== storeys[at - 1])).toBe(true);
		expect(storeys.every((storey) => storey >= 0 && storey < FLOOR_TEMPLATES)).toBe(true);
	});

	it("counts what a scope imports from and is imported by, outside itself", () => {
		const files = index.filesIn(SERVICES).map((file) => file.id);
		const stats = scopeStats(index, files, 0, SERVICES);
		expect(stats.files).toBe(files.length);
		expect(stats.uses.map((use) => use.id)).toContain("dir:src/data");
	});
});
