import { beforeEach, describe, expect, it } from "vitest";

import { indexGraph } from "@/features/code-atlas/lib/atlas-graph";
import { atlasMcpHandler, type AgentCall } from "@/features/code-atlas/lib/atlas-mcp";
import {
	atlasSession,
	setAgentsMayEdit,
	showAtlasGraph,
	withAgentNotes,
} from "@/features/code-atlas/lib/atlas-session";
import { sampleProject } from "@/features/code-atlas/lib/sample-project";

const TOKEN = "secret-token";
const calls: AgentCall[] = [];
const handle = atlasMcpHandler(TOKEN, (call) => calls.push(call));

let nextId = 1;
async function rpc(method: string, params?: Record<string, unknown>, token = TOKEN) {
	const response = await handle({
		method: "POST",
		path: `/mcp?token=${token}`,
		headers: {},
		body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
	});
	return { status: response.status, body: JSON.parse(response.body || "null") };
}

async function tool(name: string, args: Record<string, unknown> = {}) {
	const { body } = await rpc("tools/call", { name, arguments: args });
	const result = body.result as { content: { text: string }[]; isError: boolean };
	const text = result.content[0].text;
	return { isError: result.isError, text, data: result.isError ? null : JSON.parse(text) };
}

beforeEach(() => {
	showAtlasGraph(sampleProject, []);
	setAgentsMayEdit(false);
	calls.length = 0;
});

describe("Code Atlas MCP server", () => {
	it("rejects a request without the session's token", async () => {
		expect((await rpc("tools/list", undefined, "wrong")).status).toBe(401);
	});

	it("accepts the token as a bearer header, as Claude and Codex send it", async () => {
		const send = (authorization: string) =>
			handle({
				method: "POST",
				path: "/mcp",
				headers: { Authorization: authorization },
				body: JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/list" }),
			});
		expect((await send(`Bearer ${TOKEN}`)).status).toBe(200);
		expect((await send("Bearer wrong")).status).toBe(401);
	});

	it("lists its tools", async () => {
		const { body } = await rpc("tools/list");
		expect(body.result.tools.map((entry: { name: string }) => entry.name)).toEqual([
			"atlas_overview",
			"atlas_find",
			"atlas_inspect",
			"atlas_folder",
			"atlas_projects",
			"atlas_screens",
			"atlas_screen",
			"atlas_endpoints",
			"atlas_endpoint",
			"atlas_describe",
			"atlas_record_journey",
		]);
	});

	it("describes the project on screen, from the same map the user sees", async () => {
		const { data } = await tool("atlas_overview");
		expect(data.project).toBe("harbor-quotes");
		expect(data.districts.map((district: { name: string }) => district.name)).toContain("Services");
	});

	it("inspects a file with the evidence for each import", async () => {
		const { data } = await tool("atlas_inspect", { id: "file:src/services/QuoteService.ts" });
		expect(data.uses.items).toContainEqual(
			expect.objectContaining({ kind: "imports", evidence: "src/services/QuoteService.ts:2", confidence: "verified" }),
		);
	});

	it("refuses to change the map until the user allows it, and logs the refusal", async () => {
		const refused = await tool("atlas_describe", { id: "dir:src/services", note: "Pricing lives here." });
		expect(refused.isError).toBe(true);
		expect(calls.at(-1)).toMatchObject({ tool: "atlas_describe", outcome: "refused" });
	});

	it("adds notes and journeys as the agent's own, never replacing scanned facts", async () => {
		setAgentsMayEdit(true);
		await tool("atlas_describe", { id: "dir:src/services", note: "Pricing lives here." });
		const recorded = await tool("atlas_record_journey", {
			title: "Price a quote",
			hops: [
				{
					from: "sym:src/services/QuoteService.ts#QuoteService.createQuote",
					to: "sym:src/services/PricingRules.ts#PricingRules.price",
				},
				{
					from: "sym:src/services/PricingRules.ts#PricingRules.price",
					to: "sym:src/services/TaxCalculator.ts#TaxCalculator.forRegion",
				},
			],
		});
		expect(recorded.data).toMatchObject({ hops: 2, inferredHops: 1 });

		const graph = atlasSession().graph;
		if (!graph) throw new Error("no graph");
		const index = indexGraph(withAgentNotes(graph));
		expect(index.node("dir:src/services")?.agentNote).toBe("Pricing lives here.");
		const journey = index.graph.journeys.find((candidate) => candidate.title === "Price a quote");
		expect(journey?.byAgent).toBe(true);
		const steps = index.journeySteps(journey?.id ?? "");
		expect(steps.map((step) => step.edge.confidence)).toEqual(["verified", "inferred"]);
		expect(steps[0].edge.evidence).toEqual({ path: "src/services/QuoteService.ts", line: 41 });
		expect(sampleProject.nodes.find((node) => node.id === "dir:src/services")?.agentNote).toBeUndefined();
	});
});
