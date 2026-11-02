import { beforeAll, describe, expect, it } from "vitest";

import { analyzePython } from "@/features/code-atlas/lib/analyze-python";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";

import { pythonParser } from "./csharp-parser";

const project: AtlasProject = {
	id: "project:back-end",
	name: "back-end",
	dir: "back-end",
	kind: "backend",
	language: "Python",
	framework: "Django REST Framework",
	evidence: [],
	analysis: "none",
	analysisVersion: 4,
};

const FILES: Record<string, string> = {
	"back-end/config/settings.py": [
		'ROOT_URLCONF = "config.urls"',
		"REST_FRAMEWORK = {",
		'    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],',
		"}",
	].join("\n"),
	"back-end/config/urls.py": [
		"from django.urls import include, path, re_path",
		"from drf_spectacular.views import SpectacularAPIView",
		"from shop import views",
		"",
		"urlpatterns = [",
		'    path("api/", include("shop.urls")),',
		'    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),',
		'    re_path(r"^legacy/(?P<code>[A-Z]+)/$", views.legacy),',
		"]",
	].join("\n"),
	"back-end/shop/__init__.py": "",
	"back-end/shop/urls.py": [
		"from django.urls import include, path",
		"from rest_framework.routers import DefaultRouter",
		"",
		"from . import views",
		"from .views import ThingView",
		"",
		"router = DefaultRouter()",
		'router.register(r"items", views.ItemViewSet, basename="item")',
		'router.register(r"reports", views.ReportViewSet)',
		"",
		"urlpatterns = [",
		'    path("", include(router.urls)),',
		'    path("ping/", views.ping),',
		'    path("things/<int:pk>/", ThingView.as_view()),',
		'    path("loop/", include("shop.urls")),',
		"]",
	].join("\n"),
	"back-end/shop/views.py": [
		"from rest_framework import generics, viewsets",
		"from rest_framework.decorators import action, api_view, permission_classes",
		"from rest_framework.permissions import AllowAny, IsAuthenticatedOrReadOnly",
		"",
		"class ItemViewSet(viewsets.ModelViewSet):",
		"    permission_classes = [IsAuthenticatedOrReadOnly]",
		'    lookup_field = "sku"',
		"",
		"    def list(self, request):",
		"        return None",
		"",
		'    @action(detail=True, methods=["post"], url_path="archive")',
		"    def archive_item(self, request, sku=None):",
		"        return None",
		"",
		"    @action(detail=False, permission_classes=[AllowAny])",
		"    def latest(self, request):",
		"        return None",
		"",
		"class ReportViewSet(viewsets.ReadOnlyModelViewSet):",
		"    pass",
		"",
		"class ThingView(generics.RetrieveUpdateAPIView):",
		"    permission_classes = [AllowAny]",
		"",
		'@api_view(["GET", "POST"])',
		"@permission_classes([AllowAny])",
		"def ping(request):",
		"    return None",
		"",
		"def legacy(request, code):",
		"    return None",
	].join("\n"),
};

const run = (parser: Awaited<ReturnType<typeof pythonParser>>, files: Record<string, string>) =>
	analyzePython(parser, {
		project,
		sources: Object.entries(files).map(([path, text]) => ({ path, text })),
		packageJson: "",
		configs: new Map(),
	});

describe("analyzePython", () => {
	let output: ReturnType<typeof run>;
	beforeAll(async () => {
		output = run(await pythonParser(), FILES);
	});

	const endpoints = () => output.nodes.filter((node) => node.kind === "http_endpoint");
	const find = (name: string) => endpoints().find((node) => node.name === name);

	it("finds every route a viewset, generic view and function view answers, with effective paths", () => {
		expect(
			endpoints()
				.map((node) => node.name)
				.sort(),
		).toEqual(
			[
				"ANY /api/schema/",
				"ANY /legacy/{code}/",
				"DELETE /api/items/{sku}/",
				"GET /api/",
				"GET /api/items/",
				"GET /api/items/latest/",
				"GET /api/items/{sku}/",
				"GET /api/ping/",
				"GET /api/reports/",
				"GET /api/reports/{pk}/",
				"GET /api/things/{pk}/",
				"PATCH /api/items/{sku}/",
				"PATCH /api/things/{pk}/",
				"POST /api/items/",
				"POST /api/items/{sku}/archive/",
				"POST /api/ping/",
				"PUT /api/items/{sku}/",
				"PUT /api/things/{pk}/",
			].sort(),
		);
	});

	it("points each route at the line that declares it and the code that answers", () => {
		expect(find("GET /api/ping/")).toMatchObject({
			path: "back-end/shop/urls.py",
			startLine: 13,
			endpoint: { handler: "ping" },
		});
		expect(find("POST /api/items/{sku}/archive/")?.endpoint?.handler).toBe("ItemViewSet.archive_item");
		expect(find("GET /api/items/")?.endpoint?.handler).toBe("ItemViewSet.list");
		expect(find("GET /api/things/{pk}/")?.endpoint?.handler).toBe("ThingView");
		const handles = output.edges.find((edge) => edge.kind === "handles" && edge.from === find("GET /api/ping/")?.id);
		expect(handles).toMatchObject({ confidence: "verified", evidence: { path: "back-end/shop/urls.py", line: 13 } });
		expect(output.nodes.find((node) => node.id === handles?.to)).toMatchObject({
			path: "back-end/shop/views.py",
			startLine: 28,
		});
	});

	it("reads auth from the view, an action override or the REST_FRAMEWORK default", () => {
		expect(find("GET /api/ping/")?.endpoint?.auth).toBe("anonymous");
		expect(find("GET /api/things/{pk}/")?.endpoint?.auth).toBe("anonymous");
		expect(find("GET /api/items/")?.endpoint?.auth).toBe("anonymous");
		expect(find("POST /api/items/")?.endpoint?.auth).toBe("required");
		expect(find("GET /api/items/latest/")?.endpoint?.auth).toBe("anonymous");
		expect(find("GET /api/reports/")?.endpoint?.auth).toBe("required");
		expect(find("GET /api/reports/")?.summary).toContain("REST_FRAMEWORK default");
	});

	it("marks a view from an installed package as inferred and doesn't invent its methods", () => {
		const schema = find("ANY /api/schema/");
		expect(schema?.confidence).toBe("inferred");
		expect(schema?.summary).toContain("drf_spectacular.views");
		expect(output.edges.some((edge) => edge.from === schema?.id)).toBe(false);
	});

	it("explains how a nested route was reached, and survives an include loop", () => {
		expect(find("GET /api/ping/")?.summary).toContain("included at back-end/config/urls.py:6");
		expect(output.warnings).toEqual([]);
	});

	it("keeps ids unique and the same on a second run", async () => {
		const ids = output.nodes.map((node) => node.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(run(await pythonParser(), FILES).nodes.map((node) => node.id)).toEqual(ids);
	});

	it("says so when there is no URL configuration to read", async () => {
		const bare = run(await pythonParser(), { "back-end/app.py": "x = 1" });
		expect(bare.nodes).toEqual([]);
		expect(bare.warnings[0]).toContain("no ROOT_URLCONF");
	});
});
