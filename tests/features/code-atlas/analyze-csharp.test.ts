import { beforeAll, describe, expect, it } from "vitest";

import { analyzeCSharp } from "@/features/code-atlas/lib/analyze-csharp";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";
import { joinRoute, withTokens } from "@/features/code-atlas/lib/csharp-routes";
import { createLensModel } from "@/features/code-atlas/lib/lens-model";

import { csharpParser } from "./csharp-parser";

const project: AtlasProject = {
	id: "project:.",
	name: "Shop",
	dir: ".",
	kind: "backend",
	language: "C#",
	framework: "ASP.NET Core (net8.0)",
	evidence: [],
	analysis: "none",
	analysisVersion: 3,
};

const FILES: Record<string, string> = {
	"Program.cs": [
		"var app = builder.Build();",
		"builder.Services.AddHostedService<CronMain>();",
		"app.MapControllers();",
	].join("\n"),
	"Services/Discount/DiscountController.cs": [
		"namespace Shop.Services.Discount",
		"{",
		'    [Route("[controller]")]',
		"    [ApiController]",
		"    public class DiscountController : ControllerBase",
		"    {",
		"        private readonly DiscountService service;",
		"        [Authorize]",
		'        [HttpGet("Get")]',
		"        public async Task<IActionResult> HandleGet() { return null; }",
		'        [HttpPost("Add")]',
		"        public async Task<IActionResult> HandleAdd() { return null; }",
		"        [AllowAnonymous]",
		"        [HttpGet]",
		"        public IActionResult Root() { return null; }",
		'        [HttpGet("/health")]',
		"        public IActionResult Health() { return null; }",
		'        [HttpGet("by/{id:int}")]',
		"        public IActionResult ById(int id) { return null; }",
		"        [NonAction]",
		'        [HttpGet("hidden")]',
		"        public IActionResult Hidden() { return null; }",
		'        [HttpGet("private")]',
		"        private IActionResult Private() { return null; }",
		"    }",
		"}",
	].join("\n"),
	"Services/Order/OrderController.cs": [
		'[Route("api/v{version}/[controller]/[action]")]',
		"public class OrderController : BaseApi",
		"{",
		"    [HttpPost]",
		"    public IActionResult Create() { return null; }",
		'    [HttpGet("{id}")]',
		"    public IActionResult Detail(int id) { return null; }",
		'    [ActionName("Renamed")]',
		"    [HttpPut]",
		"    public IActionResult Update() { return null; }",
		"}",
		"[ApiController]",
		"public abstract class BaseApi : ControllerBase { }",
	].join("\n"),
	"Services/Secure/SecureController.cs": [
		"[Authorize]",
		"[ApiController]",
		'[Route("secure")]',
		"public class SecureController : ControllerBase",
		"{",
		"    [HttpGet]",
		"    [AllowAnonymous]",
		"    public IActionResult Open() { return null; }",
		'    [HttpGet("a")]',
		"    public IActionResult Closed() { return null; }",
		'    [HttpGet("a")]',
		"    public IActionResult Closed(int x) { return null; }",
		"}",
	].join("\n"),
	"Services/Part/PartA.cs": '[Route("p")]\n[ApiController]\npublic partial class PartController : ControllerBase { }',
	"Services/Part/PartB.cs":
		'public partial class PartController\n{\n    [HttpGet("q")]\n    public IActionResult Q() { return null; }\n}',
	"CronJob/CronMain.cs": [
		"public class CronMain : BackgroundService",
		"{",
		'    private readonly CronExpression a = CronExpression.Parse("0 0 0 * * *", CronFormat.IncludeSeconds);',
		'    private readonly CronExpression b = CronExpression.Parse("0 0 10 * * *", CronFormat.IncludeSeconds);',
		"}",
	].join("\n"),
	"Migrations/20240101_Init.Designer.cs":
		'[ApiController]\npublic class GhostController : ControllerBase { [HttpGet("ghost")] public IActionResult G() { return null; } }',
};

const run = (parser: Awaited<ReturnType<typeof csharpParser>>, files: Record<string, string>) =>
	analyzeCSharp(parser, {
		project,
		sources: Object.entries(files).map(([path, text]) => ({ path, text })),
		packageJson: "",
		configs: new Map(),
	});

describe("route composition", () => {
	it("fills in controller and action tokens, case-blind", () => {
		expect(withTokens("api/[Controller]/[action]", "Order", "Create")).toBe("api/Order/Create");
	});

	it("joins under the controller's route, or stands alone for / and ~/", () => {
		expect(joinRoute("Discount", "Get")).toBe("/Discount/Get");
		expect(joinRoute("Discount", null)).toBe("/Discount");
		expect(joinRoute("Discount", "/health")).toBe("/health");
		expect(joinRoute("Discount", "~/health")).toBe("/health");
		expect(joinRoute("", "x/{id:int}")).toBe("/x/{id:int}");
		expect(joinRoute("a/", "/b//c/")).toBe("/b/c");
	});
});

describe("analyzeCSharp", () => {
	let output: ReturnType<typeof run>;
	beforeAll(async () => {
		output = run(await csharpParser(), FILES);
	});
	const endpoints = () => output.nodes.filter((node) => node.kind === "http_endpoint");
	const named = (name: string) => endpoints().filter((node) => node.name === name);

	it("composes attribute routes the way ASP.NET Core does", () => {
		expect(
			endpoints()
				.map((node) => node.name)
				.sort(),
		).toEqual(
			[
				"GET /Discount",
				"GET /Discount/Get",
				"GET /Discount/by/{id:int}",
				"GET /health",
				"POST /Discount/Add",
				"POST /api/v{version}/Order/Create",
				"GET /api/v{version}/Order/Detail/{id}",
				"PUT /api/v{version}/Order/Renamed",
				"GET /secure",
				"GET /secure/a",
				"GET /secure/a",
				"GET /p/q",
			].sort(),
		);
	});

	it("skips private, static and [NonAction] methods and generated files", () => {
		const text = endpoints()
			.map((node) => node.name)
			.join(" ");
		expect(text).not.toMatch(/hidden|private|ghost/);
	});

	it("names the handler and its auth, from the method then the class", () => {
		const get = named("GET /Discount/Get")[0];
		expect(get.endpoint).toEqual({ handler: "DiscountController.HandleGet", auth: "required" });
		expect(named("POST /Discount/Add")[0].endpoint?.auth).toBeNull();
		expect(named("GET /Discount")[0].endpoint?.auth).toBe("anonymous");
		expect(named("GET /secure")[0].endpoint?.auth).toBe("anonymous");
		expect(named("GET /secure/a")[0].endpoint?.auth).toBe("required");
	});

	it("points the endpoint at its attribute and the handler at its name", () => {
		const get = named("GET /Discount/Get")[0];
		expect(get).toMatchObject({
			path: "Services/Discount/DiscountController.cs",
			startLine: 9,
			confidence: "verified",
		});
		expect(get.summary).toContain("[Route] at Services/Discount/DiscountController.cs:3");
		expect(get.summary).toContain("MapControllers() at Program.cs:3");
		const edge = output.edges.find((candidate) => candidate.from === get.id);
		expect(edge).toMatchObject({
			kind: "handles",
			to: "sym:Services/Discount/DiscountController.cs#DiscountController.HandleGet",
			evidence: { line: 9 },
		});
		expect(output.nodes.find((node) => node.id === edge?.to)?.startLine).toBe(10);
	});

	it("keeps overloads apart with stable ids", () => {
		const ids = named("GET /secure/a").map((node) => node.id);
		expect(ids).toEqual(["endpoint:project:.:GET:/secure/a", "endpoint:project:.:GET:/secure/a#2"]);
		expect(
			output.nodes
				.filter((node) => node.id.startsWith("sym:Services/Secure/SecureController.cs#SecureController.Closed"))
				.map((node) => node.id),
		).toEqual([
			"sym:Services/Secure/SecureController.cs#SecureController.Closed",
			"sym:Services/Secure/SecureController.cs#SecureController.Closed#2",
		]);
	});

	it("finds a background job with its schedules and where it is registered", () => {
		const job = output.nodes.find((node) => node.kind === "job");
		expect(job).toMatchObject({ name: "CronMain", path: "CronJob/CronMain.cs", startLine: 1 });
		expect(job?.summary).toContain("Schedules: 0 0 0 * * *, 0 0 10 * * *");
		expect(job?.summary).toContain("AddHostedService at Program.cs:2");
	});

	it("marks endpoints inferred when nothing maps controllers", async () => {
		const bare = run(await csharpParser(), {
			"Services/A.cs":
				'[Route("a")]\n[ApiController]\npublic class AController : ControllerBase { [HttpGet("b")] public IActionResult B() { return null; } }',
		});
		const [endpoint] = bare.nodes.filter((node) => node.kind === "http_endpoint");
		expect(endpoint).toMatchObject({ name: "GET /a/b", confidence: "inferred" });
		expect(endpoint.summary).toContain("No MapControllers() call found");
	});
});

describe("APIs lens over C# output", () => {
	it("opens a backend project in APIs, groups endpoints by path, and shows handler, auth and jobs", async () => {
		const output = run(await csharpParser(), FILES);
		const model = createLensModel({
			project: { name: "Shop", simulated: false },
			nodes: [],
			edges: [],
			districts: [],
			journeys: [],
			projects: [project],
			records: { nodes: output.nodes, edges: output.edges },
		});
		expect(model.defaultLens()).toBe("apis");
		const catalog = model.apis(null);
		expect(catalog.endpointGroups.map((group) => group.key).sort()).toEqual([
			"/Discount",
			"/Order",
			"/health",
			"/p",
			"/secure",
		]);
		expect(catalog.jobs.map((job) => job.name)).toEqual(["CronMain"]);

		const get = catalog.endpointGroups
			.find((group) => group.key === "/Discount")
			?.endpoints.find((row) => row.name === "GET /Discount/Get");
		expect(get).toMatchObject({ handler: "DiscountController.HandleGet", auth: "required" });
		const detail = model.api(get?.id ?? "");
		expect(detail).toMatchObject({
			kind: "endpoint",
			handlerAt: { path: "Services/Discount/DiscountController.cs", line: 10 },
		});
		expect(model.api(catalog.jobs[0].id)).toMatchObject({ kind: "job" });
	});
});
