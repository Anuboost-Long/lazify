import { beforeAll, describe, expect, it } from "vitest";

import { analyzeCSharp } from "@/features/code-atlas/lib/analyze-csharp";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";
import { createLensModel } from "@/features/code-atlas/lib/lens-model";

import { csharpParser } from "./csharp-parser";

const project: AtlasProject = {
	id: "project:.",
	name: "Shop",
	dir: ".",
	kind: "backend",
	language: "C#",
	framework: "ASP.NET Core",
	evidence: [],
	analysis: "none",
	analysisVersion: 4,
};

const FILES: Record<string, string> = {
	"Program.cs": [
		"builder.Services.AddScoped<DiscountService>();",
		"builder.Services.AddScoped<IMailer, SmtpMailer>();",
		"app.MapControllers();",
	].join("\n"),
	"Controllers/DiscountController.cs": [
		'[Route("[controller]")]',
		"public class DiscountController : ControllerBase",
		"{",
		"    private readonly DiscountService service;",
		"    private readonly IMailer mailer;",
		"    private readonly ILookup lookup;",
		"    public DiscountController(DiscountService s, IMailer m, ILookup l) { service = s; mailer = m; lookup = l; }",
		'    [HttpGet("Get")]',
		"    public async Task<IActionResult> Get(int roleId)",
		"    {",
		"        var rows = await service.List(roleId);",
		"        mailer.Send(1);",
		"        lookup.Find(1);",
		"        service.Unknown(1);",
		"        return null;",
		"    }",
		'    [HttpPost("Save")]',
		"    public async Task<IActionResult> Save(int id)",
		"    {",
		"        await service.Save(id);",
		"        return null;",
		"    }",
		"}",
	].join("\n"),
	"Services/DiscountService.cs": [
		"public class DiscountService",
		"{",
		"    private readonly AppDbContext context;",
		"    public DiscountService(AppDbContext c) { context = c; }",
		"    public async Task<int> List(int roleId) { return await FuncList.Run(context, roleId); }",
		"    public async Task Save(int id) { context.Discounts.Add(new Discount()); await context.SaveChangesAsync(); }",
		"    public void Save(int id, bool force) { }",
		"}",
	].join("\n"),
	"Services/FuncList.cs": [
		"public static class FuncList",
		"{",
		"    public static async Task<int> Run(AppDbContext context, int roleId)",
		"    {",
		"        return await context.Discounts.Where(d => d.RoleId == roleId).CountAsync();",
		"    }",
		"}",
	].join("\n"),
	"Data/AppDbContext.cs": [
		"public class AppDbContext : DbContext",
		"{",
		"    public DbSet<Discount> Discounts { get; set; }",
		"    public DbSet<Role> Roles { get; set; }",
		"}",
	].join("\n"),
	"Mail/SmtpMailer.cs": "public class SmtpMailer : IMailer { public void Send(int id) { } }",
	"Lookup/OnlyLookup.cs": "public class OnlyLookup : ILookup { public void Find(int id) { } }",
};

const run = (parser: Awaited<ReturnType<typeof csharpParser>>, files: Record<string, string>) =>
	analyzeCSharp(parser, {
		project,
		sources: Object.entries(files).map(([path, text]) => ({ path, text })),
		packageJson: "",
		configs: new Map(),
	});

describe("C# call chains", () => {
	let output: ReturnType<typeof run>;
	beforeAll(async () => {
		output = run(await csharpParser(), FILES);
	});

	const edge = (kind: string, from: RegExp, to: RegExp) =>
		output.edges.find((candidate) => candidate.kind === kind && from.test(candidate.from) && to.test(candidate.to));

	it("follows a handler through an injected field, a static helper and on to the data", () => {
		const toService = edge("calls", /DiscountController\.Get$/, /DiscountService\.List$/);
		expect(toService).toMatchObject({
			confidence: "verified",
			evidence: { path: "Controllers/DiscountController.cs", line: 11 },
		});
		const toHelper = edge("calls", /DiscountService\.List$/, /FuncList\.Run$/);
		expect(toHelper).toMatchObject({
			confidence: "verified",
			evidence: { path: "Services/DiscountService.cs", line: 5 },
		});
		const read = edge("reads", /FuncList\.Run$/, /data:project:\.:Discounts$/);
		expect(read).toMatchObject({ confidence: "verified", evidence: { path: "Services/FuncList.cs", line: 5 } });
		const table = output.nodes.find((node) => node.id === "data:project:.:Discounts");
		expect(table).toMatchObject({ kind: "data_access", path: "Data/AppDbContext.cs", startLine: 3 });
	});

	it("tells writes from reads on a set", () => {
		expect(edge("writes", /DiscountService\.Save$/, /Discounts$/)).toBeTruthy();
		expect(edge("reads", /DiscountService\.Save$/, /Discounts$/)).toBeUndefined();
	});

	it("resolves an interface through its registration, with that line as the note", () => {
		const call = edge("calls", /DiscountController\.Get$/, /SmtpMailer\.Send$/);
		expect(call).toMatchObject({ confidence: "verified" });
		expect(call?.note).toContain("Program.cs:2");
	});

	it("takes the only implementer of an unregistered interface as inferred, never verified", () => {
		expect(edge("calls", /DiscountController\.Get$/, /OnlyLookup\.Find$/)).toMatchObject({ confidence: "inferred" });
	});

	it("picks an overload by argument count, and counts a call it can't place", () => {
		expect(edge("calls", /DiscountController\.Save$/, /DiscountService\.Save$/)).toBeTruthy();
		const saves = output.nodes.filter((node) => node.name === "DiscountService.Save");
		expect(saves).toHaveLength(1);
		expect(output.unfollowedCalls).toBe(0);
	});

	it("leaves out an interface with two registered implementations", async () => {
		const ambiguous = run(await csharpParser(), {
			...FILES,
			"Program.cs":
				"builder.Services.AddScoped<IMailer, SmtpMailer>();\nbuilder.Services.AddScoped<IMailer, FakeMailer>();\napp.MapControllers();",
			"Mail/FakeMailer.cs": "public class FakeMailer : IMailer { public void Send(int id) { } }",
		});
		expect(ambiguous.edges.some((candidate) => /Send$/.test(candidate.to))).toBe(false);
		expect(ambiguous.unfollowedCalls).toBeGreaterThan(0);
	});

	it("does not join two classes that only share a name", async () => {
		const shared = run(await csharpParser(), {
			...FILES,
			"Other/FuncList.cs":
				"public static class FuncList { public static int Run(AppDbContext context, int roleId) { return 0; } }",
		});
		expect(shared.edges.some((candidate) => /FuncList\.Run$/.test(candidate.to))).toBe(false);
	});

	it("keeps every id stable and unique", async () => {
		const ids = output.nodes.map((node) => node.id);
		expect(new Set(ids).size).toBe(ids.length);
		const again = run(await csharpParser(), FILES);
		expect(again.nodes.map((node) => node.id)).toEqual(ids);
		expect(again.edges.map((candidate) => candidate.id)).toEqual(output.edges.map((candidate) => candidate.id));
	});

	it("lays the chain out for the endpoint's detail, each hop with its line", () => {
		const model = createLensModel({
			project: { name: "Shop", simulated: false },
			nodes: [],
			edges: [],
			districts: [],
			journeys: [],
			projects: [{ ...project, analysis: "calls" }],
			records: { nodes: output.nodes, edges: output.edges },
		});
		const endpoint = output.nodes.find((node) => node.name === "GET /Discount/Get");
		const detail = model.api(endpoint?.id ?? "");
		expect(detail?.kind).toBe("endpoint");
		if (detail?.kind !== "endpoint") return;
		const lines = detail.chain.steps.map(
			(step) => `${step.depth} ${step.via} ${step.node.name} ${step.at.path}:${step.at.line}`,
		);
		expect(lines).toContain("2 calls DiscountService.List Controllers/DiscountController.cs:11");
		expect(lines).toContain("3 calls FuncList.Run Services/DiscountService.cs:5");
		expect(lines).toContain("4 reads Discounts Services/FuncList.cs:5");
		expect(detail.chain.truncated).toBe(false);
	});
});
