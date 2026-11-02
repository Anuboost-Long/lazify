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
		"from django.urls import path",
		"from shop import views",
		"",
		"urlpatterns = [",
		'    path("close/", views.CloseView.as_view()),',
		'    path("buy/", views.BuyView.as_view()),',
		"]",
	].join("\n"),
	"api/shop/__init__.py": "",
	"api/shop/models.py": [
		"from django.db import models",
		"",
		"class Order(models.Model):",
		"    def mark_paid(self):",
		"        self.paid = True",
		"",
		"class Audit(models.Model):",
		"    pass",
	].join("\n"),
	"api/shop/serializers.py": [
		"from rest_framework import serializers",
		"from shop.models import Order",
		"",
		"class OrderSerializer(serializers.ModelSerializer):",
		"    class Meta:",
		"        model = Order",
		'        fields = ["id"]',
	].join("\n"),
	"api/shop/tasks.py": [
		"from celery import shared_task",
		"from shop.models import Audit",
		"",
		"@shared_task",
		"def send_receipt(order_id):",
		"    Audit.objects.create()",
	].join("\n"),
	"api/shop/signals.py": [
		"from django.db.models.signals import post_save",
		"from django.dispatch import receiver",
		"from shop.models import Order, Audit",
		"",
		"@receiver(post_save, sender=Order)",
		"def on_order_saved(sender, instance, **kwargs):",
		"    Audit.objects.create()",
	].join("\n"),
	"api/shop/billing.py": ["class Billing:", "    def charge(self):", "        return 1"].join("\n"),
	"api/shop/views.py": [
		"from rest_framework.views import APIView",
		"",
		"from shop.billing import Billing",
		"from shop.models import Order",
		"from shop.serializers import OrderSerializer",
		"from shop.tasks import send_receipt",
		"",
		"def charge(order):",
		"    return order.not_known()",
		"",
		"def discard(order: Order):",
		"    order.delete()",
		"",
		"class CloseView(APIView):",
		"    serializer_class = OrderSerializer",
		"",
		"    def post(self, request):",
		"        order = Order.objects.get(pk=1)",
		"        order.mark_paid()",
		"        order.save()",
		"        send_receipt.delay(order.pk)",
		"        return None",
		"",
		"class BuyView(APIView):",
		"    def post(self, request, charge):",
		"        Billing().charge()",
		"        charge()",
		"        discard(None)",
		"        serializer = OrderSerializer(data=request.data)",
		"        serializer.save()",
		"        return None",
	].join("\n"),
};

const run = (parser: Awaited<ReturnType<typeof pythonParser>>) =>
	analyzePython(parser, {
		project,
		sources: Object.entries(FILES).map(([path, text]) => ({ path, text })),
		packageJson: "",
		configs: new Map(),
	});

describe("analyzePython typed locals, serializers, signals and tasks", () => {
	let output: ReturnType<typeof run>;
	beforeAll(async () => {
		output = run(await pythonParser());
	});

	const edge = (kind: string, from: string, to: string) =>
		output.edges.find((e) => e.kind === kind && e.from.endsWith(from) && e.to.endsWith(to));
	const close = "views.py#CloseView.post";
	const buy = "views.py#BuyView.post";

	it("types a local from Model.objects.get, so its save() writes the model and its own methods are followed", () => {
		expect(edge("writes", close, "models.py#Order")).toMatchObject({
			confidence: "verified",
			evidence: { path: "api/shop/views.py", line: 20 },
		});
		expect(edge("calls", close, "models.py#Order.mark_paid")?.evidence?.line).toBe(19);
	});

	it("types an annotated parameter and a Class() receiver", () => {
		expect(edge("writes", "views.py#discard", "models.py#Order")).toMatchObject({
			confidence: "verified",
			evidence: { path: "api/shop/views.py", line: 12 },
		});
		expect(edge("calls", buy, "billing.py#Billing.charge")?.evidence?.line).toBe(26);
	});

	it("does not follow a parameter that hides a project function of the same name", () => {
		expect(edge("calls", buy, "views.py#charge")).toBeUndefined();
		expect(output.unfollowedCalls).toBeGreaterThan(0);
	});

	it("reads Meta.model through a serializer, inferred", () => {
		expect(edge("references", close, "models.py#Order")).toMatchObject({ confidence: "inferred" });
		const viaSerializer = output.edges.filter((e) => e.kind === "writes" && e.confidence === "inferred");
		expect(viaSerializer.map((e) => e.evidence?.line)).toEqual([30]);
	});

	it("lists a Celery task as a job and ties .delay() to it as inferred", () => {
		const job = output.nodes.find((node) => node.kind === "job");
		expect(job).toMatchObject({ name: "send_receipt", path: "api/shop/tasks.py" });
		expect(edge("triggers", close, "tasks.py#send_receipt")).toMatchObject({ confidence: "inferred" });
		expect(edge("writes", "tasks.py#send_receipt", "models.py#Audit")).toBeDefined();
	});

	it("lists a signal receiver as an event handler under the model it listens to, inferred", () => {
		const handler = output.nodes.find((node) => node.kind === "event_handler");
		expect(handler?.name).toBe("on_order_saved");
		expect(edge("triggers", "models.py#Order", "signals.py#on_order_saved")).toMatchObject({
			confidence: "inferred",
			evidence: { path: "api/shop/signals.py", line: 5 },
		});
		expect(edge("writes", "signals.py#on_order_saved", "models.py#Audit")).toBeDefined();
	});

	it("keeps ids unique", () => {
		expect(new Set(output.nodes.map((node) => node.id)).size).toBe(output.nodes.length);
	});
});
