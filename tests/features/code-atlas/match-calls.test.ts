import { beforeAll, describe, expect, it } from "vitest";

import type { AtlasGraph } from "@/features/code-atlas/lib/atlas-graph";
import { createLensModel } from "@/features/code-atlas/lib/lens-model";
import { matchCalls } from "@/features/code-atlas/lib/match-calls";

import { api, crossLayerGraph, web } from "./cross-layer-fixture";

describe("matching client calls to server routes", () => {
	let graph: AtlasGraph;
	beforeAll(async () => {
		graph = await crossLayerGraph();
	});

	it("pairs a TypeScript call with the Django route by method and path, with a source line on each side", () => {
		const matches = matchCalls(graph.records?.nodes ?? [], []);
		const signIn = [...matches.byCall.values()].find(
			(match) => match.endpoint.name === "POST /api/auth/sign-in/" && match.basis === "exact",
		);
		expect(signIn).toMatchObject({ confidence: "inferred", skipped: 0 });
		expect(signIn?.call.path).toBe("web/lib/auth.ts");
		expect(signIn?.endpoint).toMatchObject({ path: "api/accounts/urls.py", startLine: 4 });
		const edge = matches.edges.find((candidate) => candidate.to === signIn?.endpoint.id);
		expect(edge).toMatchObject({ kind: "routes_to", evidence: { path: "web/lib/auth.ts" } });
		expect(edge?.note).toContain("Nothing in the code shows which server");
	});

	it("reads an unknown part of a path as a wildcard, and a missing prefix as the base URL's", () => {
		const matches = matchCalls(graph.records?.nodes ?? [], []);
		const names = [...matches.byCall.values()].map(
			(match) => `${match.call.request?.path} -> ${match.endpoint.name} ${match.basis}`,
		);
		expect(names).toContain("/api/auth/me/ -> GET /api/auth/me/ exact");
		expect(names).toContain("auth/sign-in/ -> POST /api/auth/sign-in/ suffix");
	});

	it("leaves a call with no route unmatched and says so", () => {
		const matches = matchCalls(graph.records?.nodes ?? [], []);
		const nowhere = (graph.records?.nodes ?? []).find((node) => node.request?.path === "/api/unknown/");
		expect(matches.unmatched.get(nowhere?.id ?? "")).toBe("noRoute");
	});

	it("is verified only for an exact path between apps the user confirmed", () => {
		const nodes = graph.records?.nodes ?? [];
		const confirmed = matchCalls(nodes, [{ from: web.id, to: api.id }]);
		const byPath = (path: string) => [...confirmed.byCall.values()].find((match) => match.call.request?.path === path);
		expect(byPath("/api/auth/me/")).toMatchObject({ confidence: "verified" });
		expect(byPath("/api/auth/me/")?.note).toContain("You confirmed");
		expect(byPath("auth/sign-in/")).toMatchObject({ confidence: "inferred", basis: "suffix" });
	});

	it("carries a screen's trace on into the route and its handler, and an endpoint lists who calls it", () => {
		const model = createLensModel(graph, []);
		const screen = (graph.records?.nodes ?? []).find((node) => node.kind === "screen");
		const trace = model.traces(screen?.id ?? "").find((entry) => entry.call.request.path === "/api/auth/sign-in/");
		const steps = trace?.steps.map((step) => `${step.via ?? "start"}:${step.node.name}`) ?? [];
		expect(steps.slice(-3)).toEqual([
			"requests:POST /api/auth/sign-in/",
			"routes_to:POST /api/auth/sign-in/",
			"handles:SignInView.post",
		]);
		expect(trace?.end).toEqual({ kind: "served", truncated: false });

		const endpoint = (graph.records?.nodes ?? []).find(
			(node) => node.kind === "http_endpoint" && node.name === "POST /api/auth/sign-in/",
		);
		const detail = model.api(endpoint?.id ?? "");
		expect(detail?.kind === "endpoint" && detail.callers.map((caller) => caller.request.path)).toEqual(
			expect.arrayContaining(["/api/auth/sign-in/", "auth/sign-in/"]),
		);
	});

	it("shows the server route in a call's detail, and a trace that ends with the reason when there is none", () => {
		const model = createLensModel(graph, [{ from: web.id, to: api.id }]);
		const call = (graph.records?.nodes ?? []).find((node) => node.request?.path === "/api/auth/me/");
		const detail = model.api(call?.id ?? "");
		expect(detail?.kind === "call" && detail.server).toMatchObject({
			confidence: "verified",
			confirmed: true,
			client: { name: "web" },
			server: { name: "api" },
		});
		const screen = (graph.records?.nodes ?? []).find((node) => node.kind === "screen");
		const lost = model.traces(screen?.id ?? "").find((entry) => entry.call.request.path === "/api/unknown/");
		expect(lost?.end).toEqual({ kind: "noRoute" });
	});
});
