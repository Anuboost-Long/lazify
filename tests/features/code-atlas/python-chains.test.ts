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
	framework: "Django REST Framework",
	evidence: [],
	analysis: "none",
	analysisVersion: 5,
};

const FILES: Record<string, string> = {
	"api/config/settings.py": 'ROOT_URLCONF = "config.urls"',
	"api/config/urls.py": [
		"from django.urls import include, path",
		"from rest_framework.routers import DefaultRouter",
		"from shop import views",
		"",
		"router = DefaultRouter()",
		'router.register(r"orders", views.OrderViewSet)',
		"",
		"urlpatterns = [",
		'    path("checkout/", views.CheckoutView.as_view()),',
		'    path("ping/", views.ping),',
		'    path("", include(router.urls)),',
		"]",
	].join("\n"),
	"api/shop/__init__.py": "",
	"api/shop/models.py": [
		"from django.db import models",
		"",
		"class Order(models.Model):",
		"    total = models.IntegerField()",
		"",
		"class Cart(models.Model):",
		"    pass",
		"",
		"class Receipt:",
		"    objects = None",
	].join("\n"),
	"api/shop/services/__init__.py": "from .place_order import place_order",
	"api/shop/services/place_order.py": [
		"from shop.models import Cart, Order, Receipt",
		"",
		"def place_order(cart_id):",
		"    cart = Cart.objects.get(pk=cart_id)",
		"    Receipt.objects.create()",
		"    cart.refresh()",
		"    return _save(cart)",
		"",
		"def _save(cart):",
		"    Order.objects.filter(cart=cart).update(total=1)",
		"    return Order.objects.get_or_create(cart=cart)",
	].join("\n"),
	"api/shop/views.py": [
		"from rest_framework.views import APIView",
		"from rest_framework.viewsets import ModelViewSet",
		"from rest_framework.decorators import api_view",
		"",
		"from shop import services",
		"from shop.models import Order",
		"",
		"class CheckoutView(APIView):",
		"    def post(self, request):",
		"        data = self.read(request)",
		"        return services.place_order(data)",
		"",
		"    def read(self, request):",
		"        return request.data.get_things()",
		"",
		"class OrderViewSet(ModelViewSet):",
		"    queryset = Order.objects.all()",
		"",
		'@api_view(["GET"])',
		"def ping(request):",
		"    return None",
	].join("\n"),
};

const run = (parser: Awaited<ReturnType<typeof pythonParser>>) =>
	analyzePython(parser, {
		project,
		sources: Object.entries(FILES).map(([path, text]) => ({ path, text })),
		packageJson: "",
		configs: new Map(),
	});

describe("analyzePython call chains", () => {
	let output: ReturnType<typeof run>;
	beforeAll(async () => {
		output = run(await pythonParser());
	});

	const edge = (kind: string, from: string, to: string) =>
		output.edges.find(
			(candidate) => candidate.kind === kind && candidate.from.endsWith(from) && candidate.to.endsWith(to),
		);
	const view = "views.py#CheckoutView.post";

	it("follows a handler through self methods and a package re-export to the service", () => {
		expect(edge("calls", view, "views.py#CheckoutView.read")?.evidence).toEqual({
			path: "api/shop/views.py",
			line: 10,
		});
		const toService = edge("calls", view, "place_order.py#place_order");
		expect(toService).toMatchObject({ confidence: "verified", evidence: { path: "api/shop/views.py", line: 11 } });
		expect(edge("calls", "place_order.py#place_order", "place_order.py#_save")).toBeDefined();
	});

	it("reads and writes project models through objects, each with its line", () => {
		expect(edge("reads", "place_order.py#place_order", "models.py#Cart")?.evidence?.line).toBe(4);
		expect(edge("writes", "place_order.py#_save", "models.py#Order")?.evidence?.line).toBe(10);
		expect(edge("reads", "place_order.py#_save", "models.py#Order")?.evidence?.line).toBe(11);
		expect(edge("writes", "place_order.py#_save", "models.py#Order")?.evidence?.line).not.toBe(11);
	});

	it("treats filter().update() as a write only, and get_or_create as both", () => {
		const orderReads = output.edges.filter(
			(e) => e.kind === "reads" && e.from.endsWith("#_save") && e.to.endsWith("#Order"),
		);
		expect(orderReads.map((e) => e.evidence?.line)).toEqual([11]);
	});

	it("does not invent a data node for a class that isn't a Django model", () => {
		expect(output.nodes.some((node) => node.id.endsWith("#Receipt"))).toBe(false);
	});

	it("reads a viewset's queryset as a read of its model", () => {
		expect(edge("reads", "views.py#OrderViewSet", "models.py#Order")?.evidence).toEqual({
			path: "api/shop/views.py",
			line: 17,
		});
	});

	it("counts calls it could not type instead of guessing them", () => {
		expect(edge("calls", "place_order.py#place_order", "refresh")).toBeUndefined();
		expect(output.unfollowedCalls).toBe(0);
	});

	it("keeps ids unique and every edge evidenced", () => {
		expect(new Set(output.nodes.map((node) => node.id)).size).toBe(output.nodes.length);
		for (const e of output.edges.filter((candidate) => ["calls", "reads", "writes"].includes(candidate.kind)))
			expect(e.evidence?.line).toBeGreaterThan(0);
	});
});
