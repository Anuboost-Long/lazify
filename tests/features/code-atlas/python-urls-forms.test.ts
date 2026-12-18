import { beforeAll, describe, expect, it } from "vitest";

import { analyzePython } from "@/features/code-atlas/lib/analyze-python";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";

import { pythonParser } from "./csharp-parser";

const project: AtlasProject = {
	id: "project:api",
	name: "api",
	dir: "api",
	kind: "backend",
	language: "Python",
	framework: "Django",
	evidence: [],
	analysis: "none",
	analysisVersion: 5,
};

const FILES: Record<string, string> = {
	"api/config/settings.py": [
		'ROOT_URLCONF = "config.urls"',
		'REST_FRAMEWORK = {"DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"]}',
	].join("\n"),
	"api/config/urls.py": [
		"from django.urls import path",
		"from rest_framework.routers import DefaultRouter, SimpleRouter",
		"from rest_framework.urlpatterns import format_suffix_patterns",
		"from shop import views",
		"",
		"router = DefaultRouter()",
		'router.register(r"items", views.ItemViewSet)',
		"plain = SimpleRouter()",
		'plain.register(r"tags", views.ItemViewSet)',
		"",
		"urlpatterns = format_suffix_patterns([",
		'    path("home/", views.HomeView.as_view()),',
		'    path("edit/", views.EditView.as_view()),',
		'    path("members/", views.MembersView.as_view()),',
		'    path("quick/", lambda request: None),',
		"]) + router.urls",
		"urlpatterns += plain.urls",
	].join("\n"),
	"api/shop/__init__.py": "",
	"api/shop/views.py": [
		"from django.contrib.auth.mixins import LoginRequiredMixin",
		"from django.views.generic import TemplateView, UpdateView",
		"from rest_framework.viewsets import ReadOnlyModelViewSet",
		"",
		"class HomeView(TemplateView):",
		"    pass",
		"",
		"class EditView(UpdateView):",
		"    pass",
		"",
		"class MembersView(LoginRequiredMixin, TemplateView):",
		"    pass",
		"",
		"class ItemViewSet(ReadOnlyModelViewSet):",
		"    pass",
	].join("\n"),
};

describe("analyzePython URL forms", () => {
	let output: ReturnType<typeof analyzePython>;
	beforeAll(async () => {
		output = analyzePython(await pythonParser(), {
			project,
			sources: Object.entries(FILES).map(([path, text]) => ({ path, text })),
			packageJson: "",
			configs: new Map(),
		});
	});

	const find = (name: string) => output.nodes.find((node) => node.name === name);

	it("reads patterns joined with + and wrapped in format_suffix_patterns", () => {
		expect(find("GET /home/")).toBeDefined();
		expect(find("GET /items/")).toBeDefined();
		expect(find("GET /tags/")).toBeDefined();
	});

	it("answers the verbs Django's generic views answer, and takes auth from sign-in mixins only", () => {
		expect(find("GET /edit/")).toBeDefined();
		expect(find("POST /edit/")).toBeDefined();
		expect(find("GET /home/")?.endpoint?.auth).toBeNull();
		expect(find("GET /members/")?.endpoint?.auth).toBe("required");
	});

	it("lists a lambda view as an inferred ANY route instead of dropping it", () => {
		expect(find("ANY /quick/")).toMatchObject({ confidence: "inferred", endpoint: { handler: "lambda" } });
		expect(find("ANY /quick/")?.summary).toContain("lambda");
	});

	it("adds DRF's API root for a DefaultRouter only", () => {
		expect(find("GET /")).toMatchObject({
			confidence: "inferred",
			endpoint: { handler: "APIRootView", auth: "required" },
		});
		expect(output.nodes.filter((node) => node.name === "GET /")).toHaveLength(1);
	});

	it("has no leftover warnings", () => {
		expect(output.warnings).toEqual([]);
	});
});
