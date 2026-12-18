import { describe, expect, it } from "vitest";

import type { AtlasNode } from "@/features/code-atlas/lib/atlas-graph";
import type { ChainStep, EndpointChain } from "@/features/code-atlas/lib/endpoint-chain";
import { FLOW_COLUMN_GAP, FLOW_NODE_WIDTH, flowLayout } from "@/features/code-atlas/lib/flow-layout";
import { flowScene } from "@/features/code-atlas/lib/flow-scene";

const node = (id: string, name: string, kind: AtlasNode["kind"] = "symbol"): AtlasNode =>
	({ id, name, kind, path: `${id}.cs`, startLine: 3, confidence: "verified" }) as AtlasNode;

const step = (parentId: string, child: AtlasNode, depth: number, via: ChainStep["via"] = "calls"): ChainStep => ({
	depth,
	parentId,
	node: child,
	via,
	confidence: "verified",
	at: { path: "x.cs", line: 1 },
});

describe("flowLayout", () => {
	const chain: EndpointChain = {
		rootId: "endpoint",
		truncated: false,
		steps: [
			step("endpoint", node("ctl", "TripController.Get"), 1, "handles"),
			step("ctl", node("svc", "TripService.Get"), 2),
			step("svc", node("trips", "Trips", "data_access"), 3, "reads"),
			step("svc", node("fn", "FuncTrip.Load"), 3),
			step("ctl", node("err", "ErrorHelper.Fail"), 2),
		],
	};
	const flow = flowLayout(chain, { name: "GET /Trip" });
	const at = (id: string) => flow.nodes.find((n) => n.id === id);

	it("puts each hop one column to the right of what it leaves from", () => {
		const column = FLOW_NODE_WIDTH + FLOW_COLUMN_GAP;
		expect([at("endpoint")?.x, at("ctl")?.x, at("svc")?.x, at("trips")?.x]).toEqual([
			0,
			column,
			column * 2,
			column * 3,
		]);
		expect(flow.width).toBe(column * 4 - FLOW_COLUMN_GAP);
	});

	it("names the layer of each node", () => {
		expect(flow.nodes.map((n) => [n.id, n.layer])).toEqual([
			["endpoint", "endpoint"],
			["ctl", "controller"],
			["svc", "service"],
			["trips", "table"],
			["fn", "function"],
			["err", "helper"],
		]);
	});

	it("tells repositories from plain functions", () => {
		const repo: EndpointChain = {
			rootId: "endpoint",
			truncated: false,
			steps: [step("endpoint", node("r", "TripRepository.Find"), 1), step("endpoint", node("f", "Trip.Find"), 1)],
		};
		expect(flowLayout(repo, { name: "GET /Trip" }).nodes.map((n) => n.layer)).toEqual([
			"endpoint",
			"repository",
			"function",
		]);
	});

	it("never stacks two nodes in one column and centres a parent on its children", () => {
		const keys = flow.nodes.map((n) => `${n.x}:${n.y}`);
		expect(new Set(keys).size).toBe(keys.length);
		const rows = (ids: string[]) => ids.map((id) => at(id)?.y ?? 0);
		const [low, high] = rows(["trips", "fn"]);
		expect(at("svc")?.y).toBe((low + high) / 2);
	});

	it("draws one edge per hop, carrying how it was reached", () => {
		expect(flow.edges).toHaveLength(5);
		expect(flow.edges.find((e) => e.to === "trips")).toMatchObject({ from: "svc", via: "reads" });
	});
});

describe("flowScene", () => {
	const chain: EndpointChain = {
		rootId: "endpoint",
		truncated: false,
		steps: [
			step("endpoint", node("ctl", "TripController.Get"), 1, "handles"),
			step("ctl", node("trips", "Trips", "data_access"), 2, "reads"),
			step("ctl", node("fn", "Trip.Load"), 2),
		],
	};
	const scene = flowScene(flowLayout(chain, { name: "GET /Trip" }));

	it("stands every node on a pad and keeps the links between them", () => {
		expect(scene.pads).toHaveLength(4);
		expect(scene.links.map((link) => [link.key, link.data])).toEqual([
			["endpoint->ctl", false],
			["ctl->trips", true],
			["ctl->fn", false],
		]);
	});

	it("centres the chart on the origin, columns along x", () => {
		const xs = scene.pads.map((pad) => pad.position[0]);
		expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(0);
		expect(scene.pads.find((pad) => pad.node.id === "ctl")?.position[0]).toBeLessThan(
			scene.pads.find((pad) => pad.node.id === "trips")?.position[0] ?? 0,
		);
	});
});
