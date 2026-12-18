import { beforeAll, describe, expect, it } from "vitest";

import { analyzeCSharp } from "@/features/code-atlas/lib/analyze-csharp";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";

import { csharpParser } from "./csharp-parser";

const asSources = (files: Record<string, string>) => Object.entries(files).map(([path, text]) => ({ path, text }));

const project: AtlasProject = {
	id: "project:.",
	name: "Shop",
	dir: ".",
	kind: "backend",
	language: "C#",
	framework: "ASP.NET Core (net8.0)",
	evidence: [],
	analysis: "none",
	analysisVersion: 6,
};

const FILES: Record<string, string> = {
	"Program.cs": [
		"var builder = WebApplication.CreateBuilder(args);",
		"builder.Services.AddAuthorization(options => { options.FallbackPolicy = policy; });",
		"builder.Services.AddScoped(typeof(IRepository<>), typeof(Repository<>));",
		"var app = builder.Build();",
		'app.MapControllerRoute(name: "default", pattern: "{controller=Home}/{action=Index}/{id?}");',
		'var api = app.MapGroup("/api").RequireAuthorization();',
		'app.MapGet("/health", () => "ok").AllowAnonymous();',
		'api.MapGet("/orders/{id:int}", async (AppDbContext db, int id) => await db.Orders.FindAsync(id));',
		'api.MapPost("/orders", OrderHandlers.Create);',
		'api.MapDelete("/orders/{id}", Missing.Remove);',
		"app.MapOrderRoutes();",
	].join("\n"),
	"Routes/OrderRoutes.cs": [
		"public static class OrderRoutes",
		"{",
		"    public static void MapOrderRoutes(this IEndpointRouteBuilder app, RouteGroupBuilder group)",
		"    {",
		'        group.MapGet("/extra", () => 1);',
		"    }",
		"}",
	].join("\n"),
	"Handlers/OrderHandlers.cs": [
		"public static class OrderHandlers",
		"{",
		"    public static async Task<int> Create(IRepository<Order> orders) { return await orders.Add(1); }",
		"}",
	].join("\n"),
	"Data/Repository.cs": [
		"public interface IRepository<T> { }",
		"public class Repository<T> : IRepository<T> where T : class",
		"{",
		"    private readonly AppDbContext context;",
		"    private readonly DbSet<T> set;",
		"    public async Task<int> Add(int x) { await set.AddAsync(null); return 1; }",
		"    public async Task<int> Count() { return await context.Set<T>().CountAsync(); }",
		"}",
	].join("\n"),
	"Data/AppDbContext.cs": "public class AppDbContext : DbContext { public DbSet<Order> Orders { get; set; } }",
	"Controllers/HomeController.cs": [
		"public class HomeController : Controller",
		"{",
		"    public IActionResult Index() { return null; }",
		"    [HttpPost]",
		"    public IActionResult Save() { return null; }",
		"    [AllowAnonymous]",
		"    public IActionResult Landing() { return null; }",
		"}",
	].join("\n"),
};

describe("analyzeCSharp minimal APIs, conventional routes, global auth and generic repositories", () => {
	let output: ReturnType<typeof analyzeCSharp>;
	beforeAll(async () => {
		output = analyzeCSharp(await csharpParser(), {
			project,
			sources: Object.entries(FILES).map(([path, text]) => ({ path, text })),
			packageJson: "",
			configs: new Map(),
		});
	});

	const find = (name: string) => output.nodes.find((node) => node.kind === "http_endpoint" && node.name === name);
	const edge = (kind: string, from: string, to: string) =>
		output.edges.find((e) => e.kind === kind && e.from.endsWith(from) && e.to.endsWith(to));

	it("reads MapGet/MapPost under a MapGroup with the group's auth, and AllowAnonymous chained on a route", () => {
		expect(find("GET /api/orders/{id:int}")).toMatchObject({
			startLine: 8,
			endpoint: { auth: "required", handler: "Program.MapGet /orders/{id:int}" },
			confidence: "verified",
		});
		expect(find("POST /api/orders")?.endpoint?.auth).toBe("required");
		expect(find("GET /health")?.endpoint?.auth).toBe("anonymous");
	});

	it("follows a lambda's injected DbContext to the data it reads", () => {
		expect(edge("reads", "Program.cs#Program.MapGet /orders/{id:int}", ":Orders")).toBeDefined();
	});

	it("resolves a method-group handler to the project method, and says so when it can't", () => {
		expect(find("POST /api/orders")?.endpoint?.handler).toBe("OrderHandlers.Create");
		expect(edge("handles", "POST:/api/orders", "OrderHandlers.cs#OrderHandlers.Create")).toBeDefined();
		const unresolved = find("DELETE /api/orders/{id}");
		expect(unresolved).toMatchObject({ confidence: "inferred", endpoint: { handler: "Missing.Remove" } });
		expect(unresolved?.summary).toContain("couldn't be tied");
	});

	it("marks a route added to a group passed in from elsewhere as inferred, with the reason", () => {
		const extra = find("GET /extra");
		expect(extra?.confidence).toBe("inferred");
		expect(extra?.summary).toContain("group passed in");
	});

	it("routes actions without a route attribute through the conventional pattern, any verb", () => {
		expect(find("ANY /Home/Index/{id}")).toBeDefined();
		expect(find("ANY /Home/Landing/{id}")?.endpoint?.auth).toBe("anonymous");
		expect(find("ANY /Home/Save/{id}")).toBeUndefined();
	});

	it("applies a FallbackPolicy to actions that say nothing, and lets AllowAnonymous win", () => {
		expect(find("ANY /Home/Index/{id}")?.endpoint?.auth).toBe("required");
		expect(find("ANY /Home/Index/{id}")?.summary).toContain("global requirement");
	});

	it("binds a generic repository's T to the entity it was asked for", () => {
		expect(edge("writes", "Repository.cs#Repository.Add", ":Orders")).toMatchObject({
			confidence: "verified",
		});
		expect(edge("calls", "OrderHandlers.cs#OrderHandlers.Create", "Repository.cs#Repository.Add")).toBeDefined();
	});

	it("keeps ids unique", () => {
		expect(new Set(output.nodes.map((node) => node.id)).size).toBe(output.nodes.length);
	});

	it("creates nothing for MVC actions when no conventional route is mapped", async () => {
		const result = analyzeCSharp(await csharpParser(), {
			project,
			sources: asSources({
				"Program.cs": "app.MapControllers();",
				"Controllers/HomeController.cs":
					"public class HomeController : Controller { public IActionResult Index() { return null; } }",
			}),
			packageJson: "",
			configs: new Map(),
		});
		expect(result.nodes).toEqual([]);
	});
});

describe("analyzeCSharp services that controllers construct themselves", () => {
	const FILES_NEW: Record<string, string> = {
		"Program.cs": "app.MapControllers();",
		"Data/AppDbContext.cs": "public class AppDbContext : DbContext { public DbSet<Order> Orders { get; set; } }",
		"Services/OrderService.cs": [
			"public class OrderService : IOrderService",
			"{",
			"    private readonly AppDbContext context;",
			"    public OrderService(AppDbContext context) { this.context = context; }",
			"    public async Task<int> Count() { return await context.Orders.CountAsync(); }",
			"    public void Save() { context.Orders.Add(null); }",
			"}",
			"public interface IOrderService { }",
		].join("\n"),
		"Controllers/OrderController.cs": [
			'[ApiController] [Route("orders")]',
			"public class OrderController : ControllerBase",
			"{",
			"    private readonly AppDbContext context;",
			"    private readonly IOrderService injected;",
			'    [HttpGet("a")] public async Task<int> A() { return await new OrderService(context).Count(); }',
			'    [HttpGet("b")] public async Task<int> B() { var svc = new OrderService(context); return await svc.Count(); }',
			'    [HttpGet("c")] public Task<int> C() => new OrderService(context).Count();',
			'    [HttpPost("d")] public void D() { new OrderService(context) { }.Save(); }',
			'    [HttpGet("e")] public async Task<int> E() { return await ((OrderService)injected).Count(); }',
			'    [HttpGet("f")] public async Task<int> F() { return await HttpContext.RequestServices.GetRequiredService<OrderService>().Count(); }',
			'    [HttpGet("g")] public async Task<int> G() { IOrderService s = new OrderService(context); return await (s as OrderService).Count(); }',
			'    [HttpGet("h")] public async Task<int> H() { var o = Factory.Make(new Options()); return await o.Count(); }',
			"}",
		].join("\n"),
	};

	it("follows a service built in the same expression, with await, in an expression body, or through a cast or locator", async () => {
		const result = analyzeCSharp(await csharpParser(), {
			project,
			sources: asSources(FILES_NEW),
			packageJson: "",
			configs: new Map(),
		});
		const edge = (kind: string, from: string, to: string) =>
			result.edges.find((e) => e.kind === kind && e.from.endsWith(from) && e.to.endsWith(to));
		for (const action of ["A", "B", "C", "E", "F"])
			expect(edge("calls", `OrderController.${action}`, "OrderService.Count"), action).toMatchObject({
				confidence: "verified",
			});
		expect(edge("writes", "OrderService.Save", ":Orders")).toBeDefined();
		expect(edge("calls", "OrderController.D", "OrderService.Save")).toBeDefined();
		expect(edge("reads", "OrderService.Count", ":Orders")).toBeDefined();
	});

	it("does not type a local from an object that is only an argument", async () => {
		const result = analyzeCSharp(await csharpParser(), {
			project,
			sources: asSources(FILES_NEW),
			packageJson: "",
			configs: new Map(),
		});
		expect(result.edges.some((e) => e.kind === "calls" && e.from.endsWith("OrderController.H"))).toBe(false);
	});
});

describe("analyzeCSharp file uses", () => {
	it("links a controller to the service it holds and to the file that registers it", async () => {
		const result = analyzeCSharp(await csharpParser(), {
			project,
			sources: asSources({
				"Booking/BookingService.cs": "public class BookingService { public int Count() { return 1; } }",
				"Booking/BookingController.cs": [
					"public class BookingController : ControllerBase",
					"{",
					"    private readonly BookingService service;",
					"    public BookingController(BookingService Service) { service = Service; }",
					"}",
				].join("\n"),
				"Contexts/Services.cs":
					"public static class Services { static void Add(IServiceCollection s) { s.AddScoped<BookingService>(); } }",
			}),
			packageJson: "",
			configs: new Map(),
		});
		const uses = result.edges.filter((e) => e.kind === "imports" && e.to === "file:Booking/BookingService.cs");
		expect(uses.map((e) => e.from).sort()).toEqual(["file:Booking/BookingController.cs", "file:Contexts/Services.cs"]);
		expect(uses.every((e) => e.confidence === "verified")).toBe(true);
		expect(result.edges.some((e) => e.kind === "imports" && e.from === e.to)).toBe(false);
	});
});
