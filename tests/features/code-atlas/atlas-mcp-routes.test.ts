import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { analyzeCSharp } from "@/features/code-atlas/lib/analyze-csharp";
import { atlasMcpHandler } from "@/features/code-atlas/lib/atlas-mcp";
import { setAgentsMayEdit, showAtlasGraph } from "@/features/code-atlas/lib/atlas-session";

import { crossLayerGraph } from "./cross-layer-fixture";
import { csharpParser } from "./csharp-parser";

const TOKEN = "secret-token";
const handle = atlasMcpHandler(TOKEN, () => undefined);

let nextId = 1;
async function tool(name: string, args: Record<string, unknown> = {}) {
	const response = await handle({
		method: "POST",
		path: `/mcp?token=${TOKEN}`,
		headers: {},
		body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } }),
	});
	const result = JSON.parse(response.body).result as { content: { text: string }[]; isError: boolean };
	return {
		isError: result.isError,
		data: result.isError ? null : JSON.parse(result.content[0].text),
		text: result.content[0].text,
	};
}

describe("Code Atlas MCP tools for screens, endpoints and journeys", () => {
	beforeAll(async () => {
		showAtlasGraph(await crossLayerGraph(), ["one warning"]);
	});
	beforeEach(() => setAgentsMayEdit(false));

	it("lists the apps with how deeply each was read and what was found in it", async () => {
		const { data } = await tool("atlas_projects");
		expect(data.items).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ name: "web", screens: 1, apiCalls: 5 }),
				expect.objectContaining({ name: "api", endpoints: 3, language: "Python" }),
			]),
		);
		const { data: overview } = await tool("atlas_overview");
		expect(overview.projects).toHaveLength(2);
	});

	it("answers what happens when an endpoint is called, from the same graph the screens show", async () => {
		const { data: list } = await tool("atlas_endpoints", { query: "sign-in" });
		expect(list.items).toHaveLength(1);
		expect(list.items[0]).toMatchObject({
			route: "POST /api/auth/sign-in/",
			handler: "SignInView.post",
			auth: "anonymous",
			callers: 2,
			at: "api/accounts/urls.py:4",
		});

		const { data } = await tool("atlas_endpoint", { id: list.items[0].id });
		expect(data).toMatchObject({ route: "POST /api/auth/sign-in/", handler: "SignInView.post", auth: "anonymous" });
		expect(data.handlerAt).toBe("api/accounts/views.py:6");
		expect(
			data.calledFrom.items.map((caller: { request: string; match: string }) => `${caller.request} ${caller.match}`),
		).toEqual(expect.arrayContaining(["POST /api/auth/sign-in/ inferred", "POST auth/sign-in/ inferred"]));
		expect(data.scope).toContain("inferred unless the user confirmed");
	});

	it("follows a screen's request across the layers, with a line and a confidence on each step", async () => {
		const { data: screens } = await tool("atlas_screens");
		expect(screens.items[0]).toMatchObject({ route: "/login", apiCalls: 5 });
		const { data } = await tool("atlas_screen", { id: screens.items[0].id });
		const journey = data.journeys.items.find((entry: { call: string }) => entry.call === "POST /api/auth/sign-in/");
		const steps = journey.steps.map(
			(step: { via: string | null; name: string }) => `${step.via ?? "start"}:${step.name}`,
		);
		expect(steps.slice(-3)).toEqual([
			"requests:POST /api/auth/sign-in/",
			"routes_to:POST /api/auth/sign-in/",
			"handles:SignInView.post",
		]);
		expect(journey.steps.every((step: { at: string }) => /:\d+$/.test(step.at))).toBe(true);
		expect(journey.end).toBe("served");
		const lost = data.journeys.items.find((entry: { call: string }) => entry.call === "GET /api/unknown/");
		expect(lost.end).toBe("noRoute");
	});

	it("finds routes and calls by name, and inspects one with its evidence", async () => {
		const { data: found } = await tool("atlas_find", { query: "auth/me" });
		const kinds = found.routes.items.map((entry: { kind: string }) => entry.kind);
		expect(kinds).toEqual(expect.arrayContaining(["http_endpoint", "api_client_call"]));
		const endpoint = found.routes.items.find((entry: { kind: string }) => entry.kind === "http_endpoint");
		const { data } = await tool("atlas_inspect", { id: endpoint.id });
		expect(data.leadsTo.items[0]).toMatchObject({
			kind: "handles",
			confidence: "verified",
			evidence: "api/accounts/urls.py:5",
		});
	});

	it("refuses an id that isn't of the right kind, naming the tool that lists them", async () => {
		const { isError, text } = await tool("atlas_endpoint", { id: "nope" });
		expect(isError).toBe(true);
		expect(text).toContain("atlas_endpoints");
	});

	it("answers for a C# endpoint with the services and data behind its handler", async () => {
		const files: Record<string, string> = {
			"Program.cs": "app.MapControllers();",
			"Controllers/DiscountController.cs": [
				'[Route("[controller]")]',
				"public class DiscountController : ControllerBase",
				"{",
				"    private readonly DiscountService service;",
				"    [Authorize]",
				'    [HttpGet("Get")]',
				"    public async Task<IActionResult> Get(int roleId) { return await service.List(roleId); }",
				"}",
			].join("\n"),
			"Services/DiscountService.cs": [
				"public class DiscountService",
				"{",
				"    private readonly AppDbContext context;",
				"    public async Task<int> List(int roleId) { return await Funcs.Run(context, roleId); }",
				"}",
			].join("\n"),
			"Services/Funcs.cs":
				"public static class Funcs { public static async Task<int> Run(AppDbContext context, int id) { return await context.Discounts.CountAsync(); } }",
			"Data/AppDbContext.cs":
				"public class AppDbContext : DbContext { public DbSet<Discount> Discounts { get; set; } }",
		};
		const project = {
			id: "project:.",
			name: "Shop",
			dir: ".",
			kind: "backend" as const,
			language: "C#",
			framework: "ASP.NET Core",
			evidence: [],
			analysis: "calls" as const,
			analysisVersion: 4,
		};
		const out = analyzeCSharp(await csharpParser(), {
			project,
			sources: Object.entries(files).map(([path, text]) => ({ path, text })),
			packageJson: "",
			configs: new Map(),
		});
		showAtlasGraph(
			{
				nodes: [],
				edges: [],
				districts: [],
				journeys: [],
				project: { name: "Shop", simulated: false },
				projects: [project],
				records: out,
			},
			[],
		);
		const { data: list } = await tool("atlas_endpoints", { query: "Discount" });
		const { data } = await tool("atlas_endpoint", { id: list.items[0].id });
		const steps = data.thenIt.items.map(
			(step: { depth: number; via: string; name: string; at: string }) =>
				`${step.depth} ${step.via} ${step.name} ${step.at}`,
		);
		expect(steps).toEqual([
			"1 handles DiscountController.Get Controllers/DiscountController.cs:6",
			"2 calls DiscountService.List Controllers/DiscountController.cs:7",
			"3 calls Funcs.Run Services/DiscountService.cs:4",
			"4 reads Discounts Services/Funcs.cs:1",
		]);
		expect(data.calledFrom.items).toEqual([]);
	});
});
