import type { Parser } from "@vscode/tree-sitter-wasm";

import type { AnalysisInput, AnalysisOutput } from "./analyze-typescript";
import type { AtlasEdge, AtlasNode, AtlasProject, SourceLocation } from "./atlas-graph";
import { addSymbol, followChains, nameOf, symbolId, type Callable } from "./python-chains";
import { buildWorld, type PyWorld } from "./python-modules";
import { collectRoutes, type Route, type Target } from "./python-urls";

const where = (location: SourceLocation) => `${location.path}:${location.line}`;

/** `ROOT_URLCONF = "config.urls"`, or the `urls` module beside a `settings` module when none is set. */
function rootModule(world: PyWorld) {
	for (const module of world.modules.values()) {
		const assignment = module.facts.assignments.find((candidate) => candidate.name === "ROOT_URLCONF");
		if (assignment?.value.kind === "str") return world.modules.get(assignment.value.value);
	}
	for (const module of world.modules.values())
		if (module.name === "settings" || module.name.endsWith(".settings")) {
			const sibling = world.modules.get(module.name.replace(/settings$/, "urls"));
			if (sibling) return sibling;
		}
	return undefined;
}

/** The permission classes `REST_FRAMEWORK` applies to a view that sets none. */
function defaultPermissions(world: PyWorld) {
	for (const module of world.modules.values()) {
		const settings = module.facts.assignments.find((candidate) => candidate.name === "REST_FRAMEWORK");
		const listed = settings?.value.kind === "dict" ? settings.value.entries.DEFAULT_PERMISSION_CLASSES : undefined;
		if (listed?.kind === "list")
			return listed.items.flatMap((item) =>
				item.kind === "str" ? [item.value.slice(item.value.lastIndexOf(".") + 1)] : [],
			);
	}
	return undefined;
}

interface Emit {
	world: PyWorld;
	project: AtlasProject;
	nodes: Map<string, AtlasNode>;
	edges: Map<string, AtlasEdge>;
	issued: Map<string, number>;
	handlers: Callable[];
}

function handlerOf(target: Target): Callable | null {
	switch (target.kind) {
		case "method":
			return { module: target.info.module, owner: target.info.cls, fn: target.method };
		case "class":
			return { module: target.info.module, owner: target.info.cls, fn: null };
		case "function":
			return { module: target.module, owner: null, fn: target.fn };
		case "external":
		case "inline":
			return null;
	}
}

function unnamedHandler(target: Target) {
	if (target.kind === "external") return target.name;
	return target.kind === "inline" ? "lambda" : "";
}

function summaryOf(route: Route) {
	const included = route.via.length ? `, included at ${route.via.map(where).join(" → ")}` : "";
	const parts = [`Django URL configuration: route at ${where(route.routeAt)}${included}.`];
	if (route.authIsDefault) parts.push("Auth is the REST_FRAMEWORK default; the view sets none.");
	if (route.target.kind === "external")
		parts.push(
			`The view is ${route.target.name} from ${route.target.from ?? "an installed package"}; its methods aren't read.`,
		);
	if (route.target.kind === "inline") parts.push("The view is a lambda written in the URL configuration.");
	if (route.target.kind === "function" && route.verb === "ANY")
		parts.push("A plain function view with no @api_view: any HTTP method reaches it.");
	return parts.join(" ");
}

function addEndpoint(emit: Emit, route: Route) {
	const base = `endpoint:${emit.project.id}:${route.verb}:${route.path}`;
	const count = (emit.issued.get(base) ?? 0) + 1;
	emit.issued.set(base, count);
	const id = count === 1 ? base : `${base}#${count}`;
	const handler = handlerOf(route.target);
	emit.nodes.set(id, {
		id,
		kind: "http_endpoint",
		name: `${route.verb} ${route.path}`,
		path: route.routeAt.path,
		parentId: `file:${route.routeAt.path}`,
		startLine: route.routeAt.line,
		summary: summaryOf(route),
		endpoint: {
			handler: handler ? nameOf(handler) : unnamedHandler(route.target),
			auth: route.auth,
		},
		confidence: route.target.kind === "external" || route.target.kind === "inline" ? "inferred" : "verified",
		projectId: emit.project.id,
		language: emit.project.language,
		framework: emit.project.framework,
	});
	if (!handler) return;
	const handlerId = addSymbol(emit, handler);
	if (!emit.handlers.some((known) => symbolId(known) === handlerId)) emit.handlers.push(handler);
	const edgeId = `handles:${id}->${handlerId}`;
	emit.edges.set(edgeId, {
		id: edgeId,
		from: id,
		to: handlerId,
		kind: "handles",
		confidence: "verified",
		evidence: route.routeAt,
	});
}

/**
 * Django and Django REST Framework endpoints of one project, read from the URL
 * configuration the way Django reads it: from `ROOT_URLCONF` through `include()`
 * and routers to the view, with the verbs, path and permission classes each view
 * declares. A view that comes from an installed package is listed, marked inferred.
 */
export function analyzePython(parser: Parser, input: AnalysisInput): AnalysisOutput {
	const warnings: string[] = [];
	const sources = input.sources
		.filter((source) => source.path.endsWith(".py"))
		.sort((a, b) => a.path.localeCompare(b.path));
	const { world, unreadable } = buildWorld(parser, sources, input.project.dir, input.cache);
	if (unreadable)
		warnings.push(`${unreadable} Python files in ${input.project.name} couldn't be parsed and are left out.`);

	const emit: Emit = {
		world,
		project: input.project,
		nodes: new Map(),
		edges: new Map(),
		issued: new Map(),
		handlers: [],
	};
	const root = rootModule(world);
	if (!root) warnings.push(`${input.project.name}: no ROOT_URLCONF found, so no URL configuration was read.`);
	else {
		const found = collectRoutes(world, root, defaultPermissions(world));
		for (const route of found.routes) addEndpoint(emit, route);
		warnings.push(...found.warnings.slice(0, 20));
	}
	const unfollowedCalls = followChains(emit, emit.handlers);
	return {
		nodes: [...emit.nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
		edges: [...emit.edges.values()].sort((a, b) => a.id.localeCompare(b.id)),
		warnings,
		unfollowedCalls,
	};
}
