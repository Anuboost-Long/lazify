import { describe, expect, it } from "vitest";

import { indexGraph } from "@/features/code-atlas/lib/atlas-graph";
import { layoutWorld } from "@/features/code-atlas/lib/atlas-layout";
import { createAtlasReducer, initialView } from "@/features/code-atlas/lib/atlas-navigation";
import { buildProjectGraph } from "@/features/code-atlas/lib/project-graph";

const source = (path: string, text = "") => ({ path, text });

describe("buildProjectGraph", () => {
	const scan = buildProjectGraph("shop", "/work/shop", [
		source(
			"src/api/routes.ts",
			[
				'import { createOrder } from "../services/orders";',
				'import { db } from "@/data/db";',
				'import express from "express";',
				'import { missing } from "./not-here";',
				"export const router = express.Router();",
			].join("\n"),
		),
		source(
			"src/services/orders.ts",
			'import { db } from "../data/db";\n\nexport async function createOrder() {}\nexport class OrderError {}',
		),
		source("src/data/db.ts", "export const db = connect();"),
		source("src/main.ts", 'import "./api/routes";'),
	]);
	const { graph } = scan;

	it("makes one district per top-level folder, as it is on disk, guessing its job from the name", () => {
		expect(graph.districts.map((district) => [district.nodeId, district.role])).toEqual([["dir:src", "unknown"]]);
		const root = buildProjectGraph("shop", "/work/shop", [
			source("api/routes.ts"),
			source("data/db.ts"),
			source("services/orders.ts"),
			source("scripts/build.ts"),
			source("main.ts"),
		]).graph;
		expect(root.districts.map((district) => [district.nodeId, district.role]).sort()).toEqual([
			["dir:.", "unknown"],
			["dir:api", "api"],
			["dir:data", "data"],
			["dir:scripts", "unknown"],
			["dir:services", "services"],
		]);
	});

	it("records exported symbols with the line they start on", () => {
		const symbols = graph.nodes.filter((node) => node.parentId === "file:src/services/orders.ts");
		expect(symbols.map((node) => [node.name, node.kind, node.startLine])).toEqual([
			["createOrder", "function", 3],
			["OrderError", "class", 4],
		]);
	});

	it("links imports with the line they're written on, verified for relative and @/ paths", () => {
		const imports = graph.edges.filter((edge) => edge.from === "file:src/api/routes.ts");
		expect(imports.map((edge) => [edge.to, edge.confidence, edge.evidence?.line])).toEqual([
			["file:src/services/orders.ts", "verified", 1],
			["file:src/data/db.ts", "verified", 2],
		]);
		expect(graph.edges.some((edge) => edge.from === "file:src/main.ts" && edge.to === "file:src/api/routes.ts")).toBe(
			true,
		);
	});

	it("counts package imports as external and reports imports it couldn't find, never inventing them", () => {
		expect(scan.externalImports).toBe(1);
		expect(scan.warnings).toEqual(["1 imports point at files that couldn't be found; they're left out."]);
		expect(graph.nodes.some((node) => node.path.includes("not-here"))).toBe(false);
	});

	it("never splits a big folder or folds small ones: every top-level folder is its own district", () => {
		const big = ["agents", "browser", "home"].flatMap((feature) =>
			Array.from({ length: 60 }, (_, at) => source(`src/features/${feature}/file${at}.ts`)),
		);
		const tiny = Array.from({ length: 20 }, (_, folder) => source(`tiny${folder}/only.ts`));
		const { graph: whole } = buildProjectGraph("app", "/work/app", [...big, ...tiny]);
		expect(whole.districts).toHaveLength(21);
		expect(whole.districts[0].nodeId).toBe("dir:src");
		expect(whole.nodes.some((node) => node.name === "Other")).toBe(false);
		const features = whole.nodes.filter((node) => node.parentId === "dir:src/features");
		expect(features.map((node) => node.name).sort()).toEqual(["agents", "browser", "home"]);
	});

	it("is not sample data, and remembers where the project lives", () => {
		expect(graph.project).toEqual({ name: "shop", simulated: false, root: "/work/shop" });
	});
});

describe("folder layers", () => {
	const { graph } = buildProjectGraph("app", "/work/app", [
		source("services/orders/create.ts", 'import { db } from "../../data/db";'),
		source("services/orders/list.ts"),
		source("services/index.ts", 'import { create } from "./orders/create";'),
		source("data/db.ts"),
	]);
	const index = indexGraph(graph);
	const layout = layoutWorld(index);
	const reduce = createAtlasReducer(index, layout);

	it("hangs each file under its own folder, inside its district", () => {
		expect(index.node("file:services/orders/create.ts")?.parentId).toBe("dir:services/orders");
		expect(index.node("dir:services/orders")?.parentId).toBe("dir:services");
		expect(index.districtOf("file:services/orders/create.ts")?.nodeId).toBe("dir:services");
		expect(index.filesIn("dir:services").map((file) => file.path)).toHaveLength(3);
	});

	it("shows a district's subfolders as big buildings beside its loose files", () => {
		const towers = layout.blueprint("dir:services")?.towers ?? [];
		expect(towers.map((tower) => [tower.id, tower.folder ? "folder" : "file"])).toEqual([
			["dir:services/orders", "folder"],
			["file:services/index.ts", "file"],
		]);
	});

	it("opens a file in its own folder, and climbs back up one folder at a time", () => {
		const atFile = reduce(initialView(layout), { type: "open", id: "file:services/orders/list.ts" });
		expect(atFile).toMatchObject({
			sceneId: "dir:services/orders",
			selectedId: "file:services/orders/list.ts",
		});
		const fromStudio = reduce(atFile, { type: "back" });
		expect(fromStudio).toMatchObject({ studio: false, selectedId: "file:services/orders/list.ts" });
		const folderSelected = reduce(fromStudio, { type: "back" });
		const upOne = reduce(folderSelected, { type: "back" });
		expect(upOne).toMatchObject({ sceneId: "dir:services", selectedId: "dir:services/orders" });
		const outFromFolder = reduce(atFile, { type: "up" });
		expect(outFromFolder).toMatchObject({ sceneId: "dir:services", selectedId: "dir:services/orders" });
		expect(reduce(outFromFolder, { type: "up" }).sceneId).toBeNull();
	});

	it("groups a folder's links by which child holds each end", () => {
		expect(index.sceneLinks("dir:services")).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ from: "file:services/index.ts", to: "dir:services/orders" }),
				expect.objectContaining({ from: "dir:services/orders", to: "dir:data" }),
			]),
		);
	});
});
