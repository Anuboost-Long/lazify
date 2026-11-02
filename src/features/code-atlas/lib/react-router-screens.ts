import type * as TS from "typescript";

import { evaluateString } from "./ts-constants";
import { addEdge, addScreen, componentOfTag, nodeIdOf, type Context } from "./ts-context";
import { lineOf, type FileFacts } from "./ts-facts";

type RouteElement = TS.JsxElement | TS.JsxSelfClosingElement;

/** Names `Route` goes by in this file, when it comes from React Router. */
function routeNamesOf(facts: FileFacts) {
	return new Set(
		[...facts.imports]
			.filter(([, binding]) => binding.imported === "Route" && binding.specifier.startsWith("react-router"))
			.map(([local]) => local),
	);
}

const openingOf = (context: Context, element: RouteElement) =>
	context.ts.isJsxElement(element) ? element.openingElement : element;

function attributeOf(context: Context, element: RouteElement, name: string) {
	const { ts } = context;
	return openingOf(context, element).attributes.properties.find(
		(property): property is TS.JsxAttribute =>
			ts.isJsxAttribute(property) && ts.isIdentifier(property.name) && property.name.text === name,
	);
}

function attributeExpression(context: Context, attribute: TS.JsxAttribute | undefined) {
	const initializer = attribute?.initializer;
	if (!initializer) return null;
	return context.ts.isJsxExpression(initializer) ? initializer.expression : initializer;
}

/** The tag of `element={<Tag />}`, when the Route has one. */
function elementTag(context: Context, element: RouteElement) {
	const { ts } = context;
	const rendered = attributeExpression(context, attributeOf(context, element, "element"));
	if (!rendered || !(ts.isJsxElement(rendered) || ts.isJsxSelfClosingElement(rendered))) return null;
	const tag = ts.isJsxElement(rendered) ? rendered.openingElement.tagName : rendered.tagName;
	return ts.isIdentifier(tag) ? tag.text : null;
}

/** A route that only sends the user elsewhere: `element={<Navigate to="…" />}` is not a screen. */
function isRedirect(context: Context, facts: FileFacts, element: RouteElement) {
	const tag = elementTag(context, element);
	const binding = tag ? facts.imports.get(tag) : null;
	return binding?.imported === "Navigate" && binding.specifier.startsWith("react-router");
}

/** The component a Route renders: `element={<Page />}`, `Component={Page}` or `component={Page}`. */
function routeTarget(context: Context, facts: FileFacts, element: RouteElement) {
	const tag = elementTag(context, element);
	if (tag) return componentOfTag(context, facts, tag);
	for (const name of ["Component", "component"]) {
		const reference = attributeExpression(context, attributeOf(context, element, name));
		if (reference && context.ts.isIdentifier(reference)) return componentOfTag(context, facts, reference.text);
	}
	return null;
}

/** The full path below `parent`; null when this segment can't be read from the source. */
function joinedPath(context: Context, facts: FileFacts, element: RouteElement, parent: string | null) {
	const attribute = attributeOf(context, element, "path");
	if (!attribute) return parent;
	const expression = attributeExpression(context, attribute);
	const segment = expression && evaluateString(context, facts, expression as TS.Expression);
	if (segment === null || segment === undefined || parent === null) return null;
	if (segment.startsWith("/")) return segment;
	return parent === "/" ? `/${segment}` : `${parent}/${segment}`;
}

function childRoutes(context: Context, element: RouteElement, isRoute: (node: TS.Node) => node is RouteElement) {
	return context.ts.isJsxElement(element) ? element.children.filter(isRoute) : [];
}

/** How many unresolved routes this file already has, so each one keeps its place when the file above it changes. */
function unresolvedIn(context: Context, facts: FileFacts) {
	return [...context.nodes.values()].filter((node) => node.path === facts.path && node.name === "Unresolved path")
		.length;
}

function addRouteScreen(context: Context, facts: FileFacts, element: RouteElement, path: string | null) {
	if (isRedirect(context, facts, element)) return;
	const line = lineOf(facts.source, element);
	const target = routeTarget(context, facts, element);
	const resolved = path !== null;
	const id = addScreen(context, {
		route: resolved ? path || "/" : "Unresolved path",
		file: facts.path,
		line,
		summary: resolved
			? `React Router: <Route> at ${facts.path}:${line}`
			: `The path of the <Route> at ${facts.path}:${line} is computed at run time, so the screen can't be placed.`,
		confidence: resolved ? "verified" : "inferred",
		idSuffix: resolved ? "" : `@${facts.path}#${unresolvedIn(context, facts) + 1}`,
	});
	const to = id && target && nodeIdOf(context, target);
	if (id && to) addEdge(context, { from: id, to, kind: "renders", evidence: { path: facts.path, line } });
}

function addRoute(
	context: Context,
	facts: FileFacts,
	element: RouteElement,
	parent: string | null,
	isRoute: (node: TS.Node) => node is RouteElement,
) {
	const path = joinedPath(context, facts, element, parent);
	const children = childRoutes(context, element, isRoute);
	if (children.length) for (const child of children) addRoute(context, facts, child, path, isRoute);
	else addRouteScreen(context, facts, element, path);
}

/**
 * Screens from `<Route>` elements. A route with child routes is a layout, not
 * a screen. A path comes from a literal or a constant the source settles;
 * otherwise the screen is listed as "Unresolved path" and marked inferred.
 */
export function addReactRouterScreens(context: Context) {
	const { ts } = context;
	for (const facts of context.facts.values()) {
		const names = routeNamesOf(facts);
		if (!names.size) continue;

		const isRoute = (node: TS.Node): node is RouteElement => {
			if (!ts.isJsxElement(node) && !ts.isJsxSelfClosingElement(node)) return false;
			const tag = ts.isJsxElement(node) ? node.openingElement.tagName : node.tagName;
			return ts.isIdentifier(tag) && names.has(tag.text);
		};
		const visit = (node: TS.Node) => {
			if (isRoute(node)) addRoute(context, facts, node, "", isRoute);
			else ts.forEachChild(node, visit);
		};
		visit(facts.source);
	}
}
