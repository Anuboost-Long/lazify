import type { Parser } from "@vscode/tree-sitter-wasm";

import type { AnalysisInput, AnalysisOutput } from "./analyze-typescript";
import type { AtlasEdge, AtlasNode, AtlasProject, EndpointInfo, SourceLocation } from "./atlas-graph";
import { followChains, resolveType } from "./csharp-chains";
import { indexClasses, lineage, type ClassIndex, type Member, type Merged } from "./csharp-classes";
import { classRoutes, joinRoute, methodRoutes, withTokens } from "./csharp-routes";
import {
	csharpFactsOf,
	type AttributeUse,
	type ClassFacts,
	type MapGroupUse,
	type MapUse,
	type MethodFacts,
	type Registration,
	type Typed,
} from "./csharp-syntax";

/** Generated code is not the project's own: designer files, source generators, EF migration snapshots. */
const GENERATED = /\.(?:Designer|g|g\.i)\.cs$|ModelSnapshot\.cs$/;
const CONTROLLER_BASES = new Set(["ControllerBase", "Controller", "ApiController"]);
const JOB_BASES = new Set(["BackgroundService", "IHostedService"]);

interface Context {
	project: AtlasProject;
	index: ClassIndex;
	services: Registration[];
	handlers: Member[];
	mapsControllers: Registration | undefined;
	/** `RequireAuthorization()` on all controllers or a `FallbackPolicy`: endpoints with no attribute of their own ask for a sign-in. */
	globalAuth: Registration | undefined;
	conventional: Registration[];
	hosted: Map<string, Registration>;
	nodes: Map<string, AtlasNode>;
	edges: Map<string, AtlasEdge>;
	issued: Map<string, number>;
}

const stemOf = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.cs$/, "");
const isGenerated = (path: string) => GENERATED.test(path);

const baseNames = (chain: Merged[]) => new Set(chain.flatMap((cls) => cls.bases));

function firstAttribute(chain: Merged[], name: string) {
	for (const cls of chain) {
		const found = cls.attributes.find((attribute) => attribute.name === name);
		if (found) return { attribute: found, cls };
	}
	return undefined;
}

function isController(chain: Merged[]) {
	const [cls] = chain;
	if (cls.modifiers.includes("abstract")) return false;
	if (firstAttribute(chain, "ApiController")) return true;
	return cls.name.endsWith("Controller") && [...baseNames(chain)].some((base) => CONTROLLER_BASES.has(base));
}

function authOf(context: Context, chain: Merged[], method: Member): EndpointInfo["auth"] {
	const names = (attributes: AttributeUse[]) => new Set(attributes.map((attribute) => attribute.name));
	const own = names(method.attributes);
	if (own.has("AllowAnonymous")) return "anonymous";
	if (own.has("Authorize")) return "required";
	if (firstAttribute(chain, "AllowAnonymous")) return "anonymous";
	if (firstAttribute(chain, "Authorize")) return "required";
	return context.globalAuth ? "required" : null;
}

const globalAuthNote = (context: Context, auth: EndpointInfo["auth"], attributed: boolean) =>
	context.globalAuth && auth === "required" && !attributed
		? ` Auth comes from the global requirement at ${where(context.globalAuth.at)}.`
		: "";

function uniqueId(context: Context, base: string) {
	const count = (context.issued.get(base) ?? 0) + 1;
	context.issued.set(base, count);
	return count === 1 ? base : `${base}#${count}`;
}

function nodeFields(context: Context) {
	const { project } = context;
	return { projectId: project.id, language: project.language, framework: project.framework };
}

function addHandler(context: Context, cls: Merged, method: Member) {
	const entry = context.index.methods.get(method);
	const id = entry?.id ?? `sym:${method.path}#${cls.name}.${method.name}`;
	context.handlers.push(method);
	context.nodes.set(id, {
		id,
		kind: "symbol",
		name: `${cls.name}.${method.name}`,
		path: method.path,
		parentId: `file:${method.path}`,
		startLine: method.line,
		...(method.blocks.length > 0 ? { blocks: method.blocks } : {}),
		confidence: "verified",
		...nodeFields(context),
	});
	return id;
}

const at = (path: string, line: number): SourceLocation => ({ path, line });
const where = (location: SourceLocation) => `${location.path}:${location.line}`;

function addEndpoint(
	context: Context,
	input: {
		cls: Merged;
		method: Member;
		handlerId: string;
		verb: string;
		path: string;
		routeAt: SourceLocation;
		classAt: SourceLocation | null;
		auth: EndpointInfo["auth"];
		/** How the route is declared, when it isn't a route attribute. */
		routing?: string;
		inferredBecause?: string;
	},
) {
	const { cls, method, verb, path } = input;
	const id = uniqueId(context, `endpoint:${context.project.id}:${verb}:${path}`);
	const mapped = context.mapsControllers;
	const registration = mapped
		? `Mapped by MapControllers() at ${where(mapped.at)}.`
		: "No MapControllers() call found in the project's code.";
	const routes = [
		input.classAt ? `[Route] at ${where(input.classAt)}` : null,
		`route attribute at ${where(input.routeAt)}`,
	]
		.filter(Boolean)
		.join(", ");
	const attributed = method.attributes.some((attribute) => attribute.name === "Authorize");
	context.nodes.set(id, {
		id,
		kind: "http_endpoint",
		name: `${verb} ${path}`,
		path: method.path,
		parentId: `file:${method.path}`,
		startLine: input.routeAt.line,
		summary: `${input.routing ?? `ASP.NET Core attribute routing: ${routes}.`} ${registration}${globalAuthNote(context, input.auth, attributed)}${input.inferredBecause ?? ""}`,
		endpoint: { handler: `${cls.name}.${method.name}`, auth: input.auth },
		confidence: mapped && !input.inferredBecause ? "verified" : "inferred",
		...nodeFields(context),
	});
	const edgeId = `handles:${id}->${input.handlerId}`;
	context.edges.set(edgeId, {
		id: edgeId,
		from: id,
		to: input.handlerId,
		kind: "handles",
		confidence: "verified",
		evidence: input.routeAt,
	});
}

const isAction = (method: Member) =>
	method.modifiers.includes("public") &&
	!method.modifiers.includes("static") &&
	!method.attributes.some((attribute) => attribute.name === "NonAction");

/** A class route that applies to a controller: its own, or the nearest one inherited from a base controller. */
interface Prefix {
	template: string;
	at: SourceLocation | null;
}

function prefixesOf(chain: Merged[]): Prefix[] {
	const source = chain.find((candidate) => classRoutes(candidate.attributes).length > 0);
	const routes = source
		? classRoutes(source.attributes).map((route) => ({ template: route.template, at: at(source.path, route.line) }))
		: [];
	return routes.length ? routes : [{ template: "", at: null }];
}

function addActionEndpoints(context: Context, chain: Merged[], method: Member, prefixes: Prefix[]) {
	const [cls] = chain;
	const routes = methodRoutes(method.attributes);
	if (routes.length === 0) return;

	const controller = cls.name.replace(/Controller$/, "");
	const action = method.attributes.find((attribute) => attribute.name === "ActionName")?.args[0] ?? method.name;
	const auth = authOf(context, chain, method);
	const handlerId = addHandler(context, cls, method);
	for (const route of routes)
		for (const prefix of prefixes) {
			const template = route.template === null ? null : withTokens(route.template, controller, action);
			const path = joinRoute(withTokens(prefix.template, controller, action), template);
			addEndpoint(context, {
				cls,
				method,
				handlerId,
				verb: route.verb,
				path,
				routeAt: at(method.path, route.line),
				classAt: prefix.at,
				auth,
			});
		}
}

/** `{controller=Home}/{action=Index}/{id?}` for one action: tokens replaced, defaults and optional marks dropped. */
function conventionalPath(pattern: string, controller: string, action: string) {
	const text = pattern
		.replaceAll(/\{controller(?:=[^}]*)?\}/gi, controller)
		.replaceAll(/\{action(?:=[^}]*)?\}/gi, action)
		.replaceAll(/\{(\w+)(?::[^}=?]*)?\??(?:=[^}]*)?\}/g, "{$1}");
	return joinRoute("", text);
}

/** Actions with no route attribute of their own answer the `MapControllerRoute` patterns, under any verb. */
function addConventionalEndpoints(context: Context, chain: Merged[]) {
	const [cls] = chain;
	if (context.conventional.length === 0) return;
	if (firstAttribute(chain, "ApiController") || firstAttribute(chain, "Route")) return;
	const controller = cls.name.replace(/Controller$/, "");
	for (const method of cls.methods) {
		if (!isAction(method) || methodRoutes(method.attributes).length > 0) continue;
		const action = method.attributes.find((attribute) => attribute.name === "ActionName")?.args[0] ?? method.name;
		const auth = authOf(context, chain, method);
		const handlerId = addHandler(context, cls, method);
		for (const route of context.conventional)
			addEndpoint(context, {
				cls,
				method,
				handlerId,
				verb: "ANY",
				path: conventionalPath(route.pattern ?? "", controller, action),
				routeAt: route.at,
				classAt: null,
				auth,
				routing: `ASP.NET Core conventional routing: pattern "${route.pattern}" at ${where(route.at)}; the action has no route attribute, so any verb reaches it.`,
			});
	}
}

function addControllerEndpoints(context: Context, cls: Merged) {
	const chain = lineage(context.index, cls);
	if (!isController(chain)) return;
	const prefixes = prefixesOf(chain);
	for (const method of cls.methods) if (isAction(method)) addActionEndpoints(context, chain, method, prefixes);
	addConventionalEndpoints(context, chain);
}

interface MinimalFile {
	path: string;
	className: string;
	groups: MapGroupUse[];
	maps: MapUse[];
}

/** A lambda is a method of a stand-in class named after its file, so the call-chain walk treats it like any handler. */
function lambdaClass(file: MinimalFile): ClassFacts | null {
	const methods: MethodFacts[] = file.maps.flatMap((map) =>
		map.handler.kind === "lambda"
			? [{ ...map.handler.method, name: `Map${map.verb[0]}${map.verb.slice(1).toLowerCase()} ${map.template}` }]
			: [],
	);
	if (methods.length === 0) return null;
	return {
		name: file.className,
		path: file.path,
		line: 1,
		modifiers: ["static"],
		bases: [],
		attributes: [],
		methods,
		members: [],
		dbSets: [],
		cronSchedules: [],
		typeParams: [],
	};
}

/** The prefixes a map sits under: its own inline groups, then the variable's group, then that group's parent. */
function minimalPrefix(file: MinimalFile, map: MapUse) {
	const prefixes = [...map.prefixes];
	let auth = map.auth;
	let receiver = map.receiver;
	for (let hops = 0; receiver && hops < 6; hops++) {
		const group = file.groups.find((candidate) => candidate.name === receiver);
		if (!group) break;
		prefixes.unshift(...group.prefixes);
		auth ??= group.auth;
		receiver = group.receiver;
	}
	const passedIn = receiver !== null && map.receiverType === "RouteGroupBuilder";
	return { prefixes, auth, passedIn };
}

function minimalHandler(context: Context, file: MinimalFile, map: MapUse): { member: Member; cls: Merged } | null {
	if (map.handler.kind === "lambda") {
		const cls = context.index.all.find(
			(candidate) => candidate.path === file.path && candidate.name === file.className,
		);
		const member = cls?.methods.find((candidate) => candidate.line === map.line);
		return cls && member ? { member, cls } : null;
	}
	if (map.handler.kind !== "reference") return null;
	const parts = map.handler.chain.split(".");
	const method = parts.at(-1);
	const owner = parts.length > 1 ? context.index.unique(parts.at(-2) ?? "") : null;
	const classes = owner ? [owner] : context.index.all;
	const candidates = classes.flatMap((cls) =>
		cls.methods.filter((candidate) => candidate.name === method).map((member) => ({ member, cls })),
	);
	return candidates.length === 1 ? candidates[0] : null;
}

function unresolvedHandlerName(map: MapUse) {
	return map.handler.kind === "reference" ? map.handler.chain : "inline handler";
}

function addMinimalEndpoints(context: Context, file: MinimalFile) {
	for (const map of file.maps) {
		const found = minimalHandler(context, file, map);
		const { prefixes, auth, passedIn } = minimalPrefix(file, map);
		const path = `/${[...prefixes, map.template]
			.flatMap((part) => part.split("/"))
			.filter(Boolean)
			.join("/")}`;
		const routeAt = at(file.path, map.line);
		const id = uniqueId(context, `endpoint:${context.project.id}:${map.verb}:${path}`);
		const handlerName = found ? `${found.cls.name}.${found.member.name}` : unresolvedHandlerName(map);
		const caveats = [
			passedIn ? " The route is added to a group passed in from elsewhere, so that group's prefix isn't included." : "",
			found ? "" : " The handler couldn't be tied to project code.",
		].join("");
		context.nodes.set(id, {
			id,
			kind: "http_endpoint",
			name: `${map.verb} ${path}`,
			path: file.path,
			parentId: `file:${file.path}`,
			startLine: map.line,
			summary: `ASP.NET Core minimal API: Map${map.verb[0]}${map.verb.slice(1).toLowerCase()} at ${where(routeAt)}.${caveats}`,
			endpoint: { handler: handlerName, auth: auth ?? (context.globalAuth ? "required" : null) },
			confidence: passedIn || !found ? "inferred" : "verified",
			...nodeFields(context),
		});
		if (!found) continue;
		const handlerId = addHandler(context, found.cls, found.member);
		const edgeId = `handles:${id}->${handlerId}`;
		context.edges.set(edgeId, {
			id: edgeId,
			from: id,
			to: handlerId,
			kind: "handles",
			confidence: "verified",
			evidence: routeAt,
		});
	}
}

function addJob(context: Context, cls: Merged) {
	const chain = lineage(context.index, cls);
	if (cls.modifiers.includes("abstract") || ![...baseNames(chain)].some((base) => JOB_BASES.has(base))) return;
	const registration = context.hosted.get(cls.name);
	const schedules = cls.cronSchedules.length ? `Schedules: ${cls.cronSchedules.join(", ")}. ` : "";
	const registered = registration
		? `Registered with AddHostedService at ${where(registration.at)}.`
		: "No AddHostedService registration found in the project's code.";
	const id = `job:${cls.path}#${cls.name}`;
	context.nodes.set(id, {
		id,
		kind: "job",
		name: cls.name,
		path: cls.path,
		parentId: `file:${cls.path}`,
		startLine: cls.line,
		summary: `Hosted background service. ${schedules}${registered}`,
		confidence: "verified",
		...nodeFields(context),
	});
}

/** A file uses another when it holds, takes, builds or registers a type the other declares: C# has no per-file imports. */
function addFileUses(context: Context) {
	const use = (from: string, type: string | undefined, line: number, how: string) => {
		if (!type) return;
		const resolved = resolveType(context, type);
		if (resolved.kind !== "found" || resolved.cls.path === from) return;
		const id = `imports:file:${from}->file:${resolved.cls.path}`;
		if (context.edges.has(id)) return;
		context.edges.set(id, {
			id,
			from: `file:${from}`,
			to: `file:${resolved.cls.path}`,
			kind: "imports",
			confidence: resolved.confidence,
			evidence: at(from, line),
			note: `${how} ${type}.`,
		});
	};
	const useTyped = (from: string, typed: Typed, line: number, how: string) => {
		use(from, typed.type, line, how);
		use(from, typed.typeArg, line, how);
	};
	for (const cls of context.index.all) {
		for (const member of cls.members) useTyped(cls.path, member, cls.line, "Holds");
		for (const method of cls.methods) {
			for (const typed of [...method.parameters, ...method.locals]) useTyped(method.path, typed, method.line, "Takes");
			for (const call of method.calls) use(method.path, call.constructed?.type, call.line, "Builds");
		}
	}
	for (const registration of context.services)
		use(registration.at.path, registration.type, registration.at.line, "Registers");
}

/**
 * ASP.NET Core endpoints and background jobs of one C# project, from a syntax
 * tree per file. A route needs a controller, a public method and an attribute that
 * says its verb; nothing is matched by name alone. Endpoints are marked inferred
 * when no `MapControllers()` call is found, since attributes alone don't serve them.
 */
export function analyzeCSharp(parser: Parser, input: AnalysisInput): AnalysisOutput {
	const warnings: string[] = [];
	const classes: ClassFacts[] = [];
	const registrations: Registration[] = [];
	const minimal: MinimalFile[] = [];
	let unreadable = 0;

	const sources = input.sources
		.filter((source) => source.path.endsWith(".cs") && !isGenerated(source.path))
		.sort((a, b) => a.path.localeCompare(b.path));
	for (const source of sources) {
		try {
			const parse = () => csharpFactsOf(parser, source.path, source.text);
			const facts = input.cache ? input.cache.facts("cs", source.path, source.text, parse) : parse();
			classes.push(...facts.classes);
			registrations.push(...facts.registrations);
			const file: MinimalFile = {
				path: source.path,
				className: stemOf(source.path),
				groups: facts.groups,
				maps: facts.maps,
			};
			const standIn = lambdaClass(file);
			if (standIn) classes.push(standIn);
			if (file.maps.length) minimal.push(file);
		} catch {
			unreadable++;
		}
	}
	if (unreadable) warnings.push(`${unreadable} C# files in ${input.project.name} couldn't be parsed and are left out.`);

	const context: Context = {
		project: input.project,
		index: indexClasses(classes),
		services: registrations.filter((registration) => registration.kind === "service"),
		handlers: [],
		mapsControllers: registrations.find(
			(registration) => registration.kind === "controllers" || registration.kind === "conventionalRoute",
		),
		globalAuth: registrations.find((registration) => registration.kind === "requireAuth"),
		conventional: registrations.filter((registration) => registration.kind === "conventionalRoute"),
		hosted: new Map(
			registrations.flatMap((registration) =>
				registration.kind === "hostedService" && registration.type ? [[registration.type, registration] as const] : [],
			),
		),
		nodes: new Map(),
		edges: new Map(),
		issued: new Map(),
	};
	for (const cls of context.index.all) {
		addControllerEndpoints(context, cls);
		addJob(context, cls);
	}
	for (const file of minimal) addMinimalEndpoints(context, file);
	const unfollowedCalls = followChains(context, context.handlers);
	addFileUses(context);
	return {
		nodes: [...context.nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
		edges: [...context.edges.values()].sort((a, b) => a.id.localeCompare(b.id)),
		warnings,
		unfollowedCalls,
	};
}
