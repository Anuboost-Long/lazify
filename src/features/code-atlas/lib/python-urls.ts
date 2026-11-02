import type { EndpointInfo, SourceLocation } from "./atlas-graph";
import { lookup, type PyModule, type PyWorld } from "./python-modules";
import type { PyExpr, PyFunction } from "./python-syntax";
import {
	actionsOf,
	authFor,
	classPermissions,
	decoratorPermissions,
	djangoPermissions,
	extraActionsOf,
	isDjangoView,
	lineageOf,
	permissionNames,
	verbsOf,
	type ClassInfo,
	type Lineage,
} from "./python-views";

/** What answers a route: a method, a whole class (a generic view's inherited handlers), a function, or code outside the project. */
export type Target =
	| { kind: "method"; info: ClassInfo; method: PyFunction }
	| { kind: "class"; info: ClassInfo }
	| { kind: "function"; module: PyModule; fn: PyFunction }
	| { kind: "external"; name: string; from: string | null }
	/** A `lambda` written in the URL configuration: there is no named code to point at. */
	| { kind: "inline" };

export interface Route {
	/** The effective path, from the root URL configuration. */
	path: string;
	/** Upper case, or `ANY` when the view is a plain function or comes from an installed package. */
	verb: string;
	target: Target;
	routeAt: SourceLocation;
	/** The `include()` lines that lead here from the root, outermost first. */
	via: SourceLocation[];
	auth: EndpointInfo["auth"];
	/** True when the auth comes from `REST_FRAMEWORK` defaults, not from the view. */
	authIsDefault: boolean;
}

interface Walk {
	world: PyWorld;
	defaults: string[] | undefined;
	routes: Route[];
	warnings: Set<string>;
	stack: string[];
}

type Call = Extract<PyExpr, { kind: "call" }>;

interface Mount {
	module: PyModule;
	prefix: string;
	via: SourceLocation[];
}

const MAX_DEPTH = 8;
const URL_FUNCTIONS = new Set(["path", "re_path", "url"]);
const ROUTERS = new Set(["DefaultRouter", "SimpleRouter"]);

const lastSegment = (name: string) => name.slice(name.lastIndexOf(".") + 1);
const at = (module: PyModule, line: number): SourceLocation => ({ path: module.path, line });

/** Django's `<int:pk>` and a regex's `(?P<pk>\d+)` both become `{pk}`; anchors and escaped dots go. */
function patternText(route: string, regex: boolean) {
	const text = regex
		? route
				.replace(/^\^/, "")
				.replace(/\$$/, "")
				.replaceAll(/\(\?P<(\w+)>[^)]*\)/g, "{$1}")
				.replaceAll(String.raw`\.`, ".")
		: route;
	return text.replaceAll(/<(?:\w+:)?(\w+)>/g, "{$1}");
}

const joinPath = (prefix: string, route: string) => `/${prefix}/${route}`.replaceAll(/\/{2,}/g, "/");

function addRoute(walk: Walk, mount: Mount, found: Omit<Route, "via" | "path"> & { route: string }) {
	const { route, ...rest } = found;
	walk.routes.push({ ...rest, path: joinPath(mount.prefix, route), via: mount.via });
}

function permissionsFor(walk: Walk, own: string[] | undefined) {
	return { names: own ?? walk.defaults, isDefault: own === undefined && walk.defaults !== undefined };
}

function addVerbs(
	walk: Walk,
	mount: Mount,
	base: { route: string; routeAt: SourceLocation; lineage: Lineage },
	answers: Map<string, { info: ClassInfo; method?: PyFunction }>,
) {
	const { names, isDefault } = isDjangoView(base.lineage)
		? { names: djangoPermissions(base.lineage), isDefault: false }
		: permissionsFor(walk, classPermissions(base.lineage));
	for (const [verb, answer] of answers)
		addRoute(walk, mount, {
			route: base.route,
			verb: verb.toUpperCase(),
			target: answer.method
				? { kind: "method", info: answer.info, method: answer.method }
				: { kind: "class", info: answer.info },
			routeAt: base.routeAt,
			auth: authFor(names, verb),
			authIsDefault: isDefault,
		});
}

function addExternal(
	walk: Walk,
	mount: Mount,
	route: string,
	routeAt: SourceLocation,
	name: string,
	from: string | null,
) {
	addRoute(walk, mount, {
		route,
		verb: "ANY",
		target: { kind: "external", name, from },
		routeAt,
		auth: null,
		authIsDefault: false,
	});
}

/** A function view: `@api_view(["GET", "POST"])` names its verbs; without it Django lets any verb through. */
function addFunction(
	walk: Walk,
	mount: Mount,
	found: { module: PyModule; fn: PyFunction; route: string; routeAt: SourceLocation },
) {
	const { module, fn, route, routeAt } = found;
	const decorated = fn.decorators.find((decorator) => lastSegment(decorator.name) === "api_view");
	const listed = decorated?.args[0];
	const verbs =
		listed?.kind === "list"
			? listed.items.flatMap((item) => (item.kind === "str" ? [item.value.toLowerCase()] : []))
			: ["get"];
	const { names, isDefault } = permissionsFor(walk, decoratorPermissions(fn.decorators));
	for (const verb of decorated ? verbs : ["any"])
		addRoute(walk, mount, {
			route,
			verb: verb.toUpperCase(),
			target: { kind: "function", module, fn },
			routeAt,
			auth: verb === "any" ? null : authFor(names, verb),
			authIsDefault: isDefault,
		});
}

/** `View.as_view({"get": "list"})` names the action each verb runs. */
function actionMap(expr: PyExpr | undefined) {
	if (expr?.kind !== "dict") return undefined;
	return Object.entries(expr.entries).flatMap(([verb, action]) =>
		action.kind === "str" ? [[verb, action.value] as const] : [],
	);
}

function addClassView(walk: Walk, mount: Mount, view: Call, route: string, routeAt: SourceLocation) {
	const base = view.callee.kind === "name" ? view.callee.name.replace(/\.as_view$/, "") : "";
	const ref = lookup(walk.world, mount.module, base);
	if (ref.kind === "external") return addExternal(walk, mount, route, routeAt, lastSegment(ref.name), ref.from);
	if (ref.kind !== "class" || ref.rest.length > 0) {
		walk.warnings.add(`${mount.module.path}:${view.line}: couldn't tell which class "${base}" is.`);
		return;
	}
	const info = { module: ref.module, cls: ref.cls };
	const lineage = lineageOf(walk.world, info);
	const map = actionMap(view.args[0]);
	const answers = new Map<string, { info: ClassInfo; method?: PyFunction }>();
	if (map) {
		for (const [verb, action] of map) {
			const method = lineage.chain.flatMap((owner) =>
				owner.cls.methods
					.filter((candidate) => candidate.name === action)
					.map((found) => ({ info: owner, method: found })),
			)[0];
			answers.set(verb, method ?? { info });
		}
	} else for (const [verb, answer] of verbsOf(lineage)) answers.set(verb, answer);
	addVerbs(walk, mount, { route, routeAt, lineage }, answers);
}

function addInline(walk: Walk, mount: Mount, route: string, routeAt: SourceLocation) {
	addRoute(walk, mount, { route, verb: "ANY", target: { kind: "inline" }, routeAt, auth: null, authIsDefault: false });
}

function addView(walk: Walk, mount: Mount, view: PyExpr | undefined, route: string, routeAt: SourceLocation) {
	if (view?.kind === "lambda") return addInline(walk, mount, route, routeAt);
	if (view?.kind === "call" && view.callee.kind === "name" && view.callee.name.endsWith(".as_view"))
		return addClassView(walk, mount, view, route, routeAt);
	if (view?.kind === "name") {
		const ref = lookup(walk.world, mount.module, view.name);
		if (ref.kind === "function" && ref.rest.length === 0)
			return addFunction(walk, mount, { module: ref.module, fn: ref.fn, route, routeAt });
		if (ref.kind === "external") return addExternal(walk, mount, route, routeAt, lastSegment(ref.name), ref.from);
	}
	walk.warnings.add(`${routeAt.path}:${routeAt.line}: couldn't tell what view "${route}" leads to.`);
}

interface Router {
	/** `DefaultRouter` also serves a root view listing its collections, unless `include_root_view=False`. */
	rootView: { line: number } | null;
	trailingSlash: boolean;
	registrations: { prefix: string; view: PyExpr | undefined; line: number }[];
}

/** `router = DefaultRouter()` and the `router.register(...)` lines that fill it. */
function routerOf(module: PyModule, name: string): Router | undefined {
	const made = module.facts.assignments.find(
		(assignment) =>
			assignment.name === name &&
			assignment.value.kind === "call" &&
			assignment.value.callee.kind === "name" &&
			ROUTERS.has(lastSegment(assignment.value.callee.name)),
	);
	if (made?.value.kind !== "call") return undefined;
	const slash = made.value.kwargs.trailing_slash;
	const rootOff = made.value.kwargs.include_root_view;
	return {
		rootView:
			made.value.callee.kind === "name" &&
			lastSegment(made.value.callee.name) === "DefaultRouter" &&
			!(rootOff?.kind === "name" && rootOff.name === "False")
				? { line: made.value.line }
				: null,
		trailingSlash: !(slash?.kind === "name" && slash.name === "False"),
		registrations: module.facts.statements
			.filter((call) => call.callee.kind === "name" && call.callee.name === `${name}.register`)
			.map((call) => ({
				prefix: call.args[0]?.kind === "str" ? call.args[0].value : "",
				view: call.args[1],
				line: call.line,
			})),
	};
}

interface ExtraBase {
	lineage: Lineage;
	prefix: string;
	key: string;
	trailingSlash: boolean;
	routeAt: SourceLocation;
}

/** Methods marked `@action`: a path under the collection, or under one item when `detail=True`. */
function addExtraActions(walk: Walk, mount: Mount, base: ExtraBase) {
	for (const extra of extraActionsOf(base.lineage)) {
		const own = permissionNames(extra.permissions);
		const permitted = permissionsFor(walk, own ?? classPermissions(base.lineage));
		const under = extra.detail ? `${base.prefix}/${base.key}` : base.prefix;
		const route = `${under}/${extra.urlPath}${base.trailingSlash ? "/" : ""}`;
		for (const verb of extra.verbs)
			addRoute(walk, mount, {
				route,
				verb: verb.toUpperCase(),
				target: { kind: "method", info: extra.info, method: extra.method },
				routeAt: base.routeAt,
				auth: authFor(permitted.names, verb),
				authIsDefault: permitted.isDefault && own === undefined,
			});
	}
}

function addRegistration(walk: Walk, mount: Mount, router: Router, registration: Router["registrations"][number]) {
	const routeAt = at(mount.module, registration.line);
	const ref = registration.view?.kind === "name" ? lookup(walk.world, mount.module, registration.view.name) : undefined;
	const prefix = patternText(registration.prefix, false).replaceAll(/^\^|\$$/g, "");
	const collection = router.trailingSlash ? `${prefix}/` : prefix;
	if (ref?.kind !== "class" || ref.rest.length > 0) {
		walk.warnings.add(`${routeAt.path}:${routeAt.line}: couldn't tell which viewset "${prefix}" registers.`);
		return;
	}
	const info = { module: ref.module, cls: ref.cls };
	const lineage = lineageOf(walk.world, info);
	const lookupField = lineage.chain
		.map((owner) => owner.cls.attributes.lookup_field)
		.find((value) => value?.kind === "str");
	const key = `{${lookupField?.kind === "str" ? lookupField.value : "pk"}}`;
	const detail = router.trailingSlash ? `${prefix}/${key}/` : `${prefix}/${key}`;
	const actions = actionsOf(lineage);
	const routes: [string, string, string][] = [
		["list", collection, "get"],
		["create", collection, "post"],
		["retrieve", detail, "get"],
		["update", detail, "put"],
		["partial_update", detail, "patch"],
		["destroy", detail, "delete"],
	];
	const { names, isDefault } = permissionsFor(walk, classPermissions(lineage));
	for (const [action, route, verb] of routes) {
		const answer = actions.get(action);
		if (!answer) continue;
		addRoute(walk, mount, {
			route,
			verb: verb.toUpperCase(),
			target: answer.method
				? { kind: "method", info: answer.info, method: answer.method }
				: { kind: "class", info: answer.info },
			routeAt,
			auth: authFor(names, verb),
			authIsDefault: isDefault,
		});
	}
	addExtraActions(walk, mount, { lineage, prefix, key, trailingSlash: router.trailingSlash, routeAt });
}

function expandRouter(walk: Walk, mount: Mount, name: string) {
	const router = routerOf(mount.module, name);
	if (!router) {
		walk.warnings.add(`${mount.module.path}: couldn't find the router "${name}".`);
		return;
	}
	for (const registration of router.registrations) addRegistration(walk, mount, router, registration);
	if (router.rootView)
		addRoute(walk, mount, {
			route: "",
			verb: "GET",
			target: { kind: "external", name: "APIRootView", from: "rest_framework.routers" },
			routeAt: at(mount.module, router.rootView.line),
			auth: authFor(walk.defaults, "get"),
			authIsDefault: walk.defaults !== undefined,
		});
}

/** `include("app.urls")`, `include(("app.urls", "ns"))`, `include(router.urls)`, `include(module.urlpatterns)`. */
function includeTarget(expr: PyExpr | undefined) {
	if (expr?.kind === "str") return expr;
	if (expr?.kind === "list") return expr.items[0]?.kind === "str" ? expr.items[0] : undefined;
	return expr?.kind === "name" ? expr : undefined;
}

function follow(walk: Walk, mount: Mount, target: PyExpr, include: Call, route: string) {
	const next: Mount = {
		...mount,
		prefix: joinPath(mount.prefix, route),
		via: [...mount.via, at(mount.module, include.line)],
	};
	if (target.kind === "str") {
		const module = walk.world.modules.get(target.value);
		if (module) walkModule(walk, { ...next, module });
		else walk.warnings.add(`include("${target.value}") leads to a package that isn't part of the project.`);
		return;
	}
	if (target.kind !== "name") return;
	if (target.name.endsWith(".urls") && !target.name.slice(0, -5).includes(".")) {
		expandRouter(walk, next, target.name.slice(0, -5));
		return;
	}
	const ref = lookup(walk.world, mount.module, target.name.replace(/\.urlpatterns$/, ""));
	if (ref.kind === "module") walkModule(walk, { ...next, module: ref.module });
	else walk.warnings.add(`${mount.module.path}:${include.line}: couldn't follow include of "${target.name}".`);
}

function handlePattern(walk: Walk, mount: Mount, item: PyExpr) {
	if (item.kind !== "call" || item.callee.kind !== "name" || !URL_FUNCTIONS.has(lastSegment(item.callee.name))) return;
	const [routeArg, view] = item.args;
	if (routeArg?.kind !== "str") return;
	const route = patternText(routeArg.value, lastSegment(item.callee.name) !== "path");
	const routeAt = at(mount.module, item.line);
	if (view?.kind === "call" && view.callee.kind === "name" && lastSegment(view.callee.name) === "include") {
		const target = includeTarget(view.args[0]);
		if (target) follow(walk, mount, target, view, route);
		return;
	}
	addView(walk, mount, view, route, routeAt);
}

/** What `urlpatterns` can be: a list, `router.urls`, parts joined with `+`, or wrapped in `format_suffix_patterns(...)`. */
function handlePatterns(walk: Walk, mount: Mount, value: PyExpr) {
	switch (value.kind) {
		case "list":
			for (const item of value.items) handlePattern(walk, mount, item);
			break;
		case "concat":
			for (const part of value.parts) handlePatterns(walk, mount, part);
			break;
		case "name":
			if (value.name.endsWith(".urls")) expandRouter(walk, mount, value.name.slice(0, -5));
			break;
		case "call":
			if (value.callee.kind === "name" && lastSegment(value.callee.name) === "format_suffix_patterns" && value.args[0])
				handlePatterns(walk, mount, value.args[0]);
			break;
	}
}

function walkModule(walk: Walk, mount: Mount) {
	if (walk.stack.includes(mount.module.name) || walk.stack.length >= MAX_DEPTH) return;
	walk.stack.push(mount.module.name);
	for (const assignment of mount.module.facts.assignments)
		if (assignment.name === "urlpatterns") handlePatterns(walk, mount, assignment.value);
	walk.stack.pop();
}

/** Every route reachable from the root URL configuration, with its effective path, answering code and auth. */
export function collectRoutes(world: PyWorld, root: PyModule, defaults: string[] | undefined) {
	const walk: Walk = { world, defaults, routes: [], warnings: new Set(), stack: [] };
	walkModule(walk, { module: root, prefix: "", via: [] });
	return { routes: walk.routes, warnings: [...walk.warnings] };
}
