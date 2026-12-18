import type * as TS from "typescript";

import { asFunction, functionKey, resolveFunction, type FunctionNode } from "./ts-callee";
import { evaluateString, strip } from "./ts-constants";
import { locateLocal, type Context } from "./ts-context";
import type { FileFacts, TsApi } from "./ts-facts";
import { urlPartsOf, type UrlPart } from "./ts-url";

const AXIOS_VERBS = new Set(["get", "post", "put", "patch", "delete", "head", "options"]);

/** An HTTP call made directly with `fetch` or axios, before the URL is read. */
export interface Primitive {
	kind: "fetch" | "axios";
	/** Settled by the call itself: `axios.post` is POST, a `fetch` without a method is GET. */
	fixedMethod: string | null;
	/** The URL, when it is the call's own argument. */
	urlExpression: TS.Expression | null;
	/** The `{ url, method }` object, when the call takes one. */
	config: TS.Expression | null;
	/** `fetch`'s second argument. */
	init: TS.Expression | null;
}

/** How a function exposes the URL and method of the request it makes. */
export interface WrapperSpec {
	urlArg: number;
	/** The property of that argument holding the URL; null when the argument is the URL. */
	urlProp: string | null;
	methodProp: string | null;
	fixedMethod: string | null;
	/** When the method is its own positional parameter: that argument's index. */
	methodArg?: number;
	/** What the wrapper puts before the URL it is given: the base URL in `${BASE}${path}`. */
	lead?: UrlPart[];
}

interface Binding {
	index: number;
	prop: string | null;
}

/** The expression written for property `name` of an object literal, including `{ name }`. */
export function propertyExpression(
	ts: TsApi,
	expression: TS.Expression | null | undefined,
	name: string,
): TS.Expression | null {
	const object = expression && strip(ts, expression);
	if (!object || !ts.isObjectLiteralExpression(object)) return null;
	for (const property of object.properties) {
		if (!property.name || !ts.isIdentifier(property.name) || property.name.text !== name) continue;
		if (ts.isPropertyAssignment(property)) return property.initializer;
		if (ts.isShorthandPropertyAssignment(property)) return property.name;
	}
	return null;
}

function isAxiosRoot(context: Context, facts: FileFacts, expression: TS.Expression, hops = 0): boolean {
	const { ts } = context;
	const value = strip(ts, expression);
	if (!ts.isIdentifier(value) || hops > 4) return false;
	if (facts.imports.get(value.text)?.specifier === "axios") return true;

	const located = locateLocal(context, facts, value.text, 0);
	const created = located?.declaration.initializer && strip(ts, located.declaration.initializer);
	const callee = created && ts.isCallExpression(created) ? strip(ts, created.expression) : null;
	return Boolean(
		located &&
		callee &&
		ts.isPropertyAccessExpression(callee) &&
		callee.name.text === "create" &&
		isAxiosRoot(context, located.facts, callee.expression, hops + 1),
	);
}

function fetchPrimitive(call: TS.CallExpression): Primitive {
	const [, init] = call.arguments;
	return {
		kind: "fetch",
		fixedMethod: null,
		urlExpression: call.arguments[0] ?? null,
		config: null,
		init: init ?? null,
	};
}

function axiosCallPrimitive(call: TS.CallExpression): Primitive {
	const [first, second] = call.arguments;
	return { kind: "axios", fixedMethod: null, urlExpression: null, config: first ?? null, init: second ?? null };
}

/** The `fetch`/axios call this is, or null for any other call. */
export function primitiveOf(context: Context, facts: FileFacts, call: TS.CallExpression): Primitive | null {
	const { ts } = context;
	const callee = strip(ts, call.expression);

	if (ts.isIdentifier(callee)) {
		if (callee.text === "fetch" && !locateLocal(context, facts, "fetch", 0)) return fetchPrimitive(call);
		return isAxiosRoot(context, facts, callee) ? axiosCallPrimitive(call) : null;
	}
	if (!ts.isPropertyAccessExpression(callee) || !isAxiosRoot(context, facts, callee.expression)) return null;

	const verb = callee.name.text;
	if (verb === "request")
		return { kind: "axios", fixedMethod: null, urlExpression: null, config: call.arguments[0] ?? null, init: null };
	if (!AXIOS_VERBS.has(verb)) return null;
	return {
		kind: "axios",
		fixedMethod: verb.toUpperCase(),
		urlExpression: call.arguments[0] ?? null,
		config: call.arguments[1] ?? null,
		init: null,
	};
}

/** `GET`, `post`…: the method when the source writes it as a string. */
export function methodFrom(context: Context, facts: FileFacts, expression: TS.Expression | null) {
	const value = expression && evaluateString(context, facts, expression);
	return value ? value.toUpperCase() : null;
}

function parameterBindings(ts: TsApi, fn: FunctionNode) {
	const bindings = new Map<string, Binding>();
	fn.parameters.forEach((parameter, index) => {
		if (ts.isIdentifier(parameter.name)) bindings.set(parameter.name.text, { index, prop: null });
		else if (ts.isObjectBindingPattern(parameter.name))
			for (const element of parameter.name.elements) {
				if (!ts.isIdentifier(element.name)) continue;
				const property = element.propertyName ?? element.name;
				if (ts.isIdentifier(property)) bindings.set(element.name.text, { index, prop: property.text });
			}
	});
	return bindings;
}

/** A parameter's property when `expression` is exactly that parameter (or one of its destructured fields). */
function boundTo(ts: TsApi, bindings: Map<string, Binding>, expression: TS.Expression | null) {
	const value = expression && strip(ts, expression);
	return value && ts.isIdentifier(value) ? bindings.get(value.text) : undefined;
}

/** `path`, `${BASE}${path}` or `BASE + path`: the parameter the URL ends in, and the parts written before it. */
function urlWithLead(
	context: Context,
	facts: FileFacts,
	bindings: Map<string, Binding>,
	expression: TS.Expression | null,
) {
	const { ts } = context;
	const value = expression && strip(ts, expression);
	if (!value) return null;
	const direct = boundTo(ts, bindings, value);
	if (direct) return { url: direct, lead: [] as UrlPart[] };
	if (ts.isTemplateExpression(value)) {
		const at = value.templateSpans.findIndex((span) => boundTo(ts, bindings, span.expression));
		const span = value.templateSpans[at];
		const url = span && boundTo(ts, bindings, span.expression);
		if (!url) return null;
		const before = value.templateSpans.slice(0, at);
		const text = (value: string): UrlPart[] => (value ? [{ kind: "text", value }] : []);
		const lead = text(value.head.text);
		for (const earlier of before)
			lead.push(...urlPartsOf(context, facts, earlier.expression), ...text(earlier.literal.text));
		return { url, lead };
	}
	if (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.PlusToken) {
		const url = boundTo(ts, bindings, value.right);
		return url ? { url, lead: urlPartsOf(context, facts, value.left) } : null;
	}
	return null;
}

function wrapperFromUrl(
	context: Context,
	facts: FileFacts,
	bindings: Map<string, Binding>,
	primitive: Primitive,
): WrapperSpec | null {
	const { ts } = context;
	const found = urlWithLead(context, facts, bindings, primitive.urlExpression);
	if (!found) return null;
	const { url, lead } = found;
	const method = boundTo(ts, bindings, propertyExpression(ts, primitive.init, "method"));
	const separate = method?.prop === null && method.index !== url.index ? method.index : undefined;
	return {
		urlArg: url.index,
		urlProp: url.prop,
		methodProp: method?.index === url.index ? method.prop : null,
		fixedMethod: primitive.fixedMethod,
		methodArg: separate,
		lead: lead.length ? lead : undefined,
	};
}

function wrapperFromConfig(
	context: Context,
	facts: FileFacts,
	bindings: Map<string, Binding>,
	primitive: Primitive,
): WrapperSpec | null {
	const { ts } = context;
	const whole = boundTo(ts, bindings, primitive.config);
	if (whole?.prop === null)
		return { urlArg: whole.index, urlProp: "url", methodProp: "method", fixedMethod: primitive.fixedMethod };

	const url = boundTo(ts, bindings, propertyExpression(ts, primitive.config, "url"));
	if (!url) return null;
	const methodExpression = propertyExpression(ts, primitive.config, "method");
	const method = boundTo(ts, bindings, methodExpression);
	return {
		urlArg: url.index,
		urlProp: url.prop,
		methodProp: method?.index === url.index ? method.prop : null,
		fixedMethod: primitive.fixedMethod ?? methodFrom(context, facts, methodExpression),
	};
}

/** A call to a known shared client whose URL is this function's own parameter: this function forwards it. */
function wrapperFromForwarding(
	context: Context,
	facts: FileFacts,
	bindings: Map<string, Binding>,
	call: TS.CallExpression,
	wrappers: Map<string, WrapperSpec>,
): WrapperSpec | null {
	const { ts } = context;
	const ref = resolveFunction(context, facts, call.expression);
	const inner = ref && ref !== "unfollowed" ? wrappers.get(ref.key) : undefined;
	if (!inner) return null;

	const argument = call.arguments[inner.urlArg];
	const urlExpression = inner.urlProp === null ? argument : propertyExpression(ts, argument, inner.urlProp);
	const url = boundTo(ts, bindings, urlExpression);
	if (!url) return null;
	const methodExpression = inner.methodProp ? propertyExpression(ts, argument, inner.methodProp) : null;
	const method = boundTo(ts, bindings, methodExpression);
	return {
		urlArg: url.index,
		urlProp: url.prop,
		methodProp: method?.index === url.index ? method.prop : null,
		fixedMethod: inner.fixedMethod ?? methodFrom(context, facts, methodExpression),
		lead: inner.lead,
	};
}

function wrapperIn(
	context: Context,
	facts: FileFacts,
	fn: FunctionNode,
	wrappers: Map<string, WrapperSpec>,
): WrapperSpec | null {
	const { ts } = context;
	const bindings = parameterBindings(ts, fn);
	if (bindings.size === 0) return null;

	let found: WrapperSpec | null = null;
	const visit = (node: TS.Node) => {
		if (found) return;
		if (ts.isCallExpression(node)) {
			const primitive = primitiveOf(context, facts, node);
			found = primitive
				? (wrapperFromUrl(context, facts, bindings, primitive) ??
					wrapperFromConfig(context, facts, bindings, primitive))
				: wrapperFromForwarding(context, facts, bindings, node, wrappers);
		}
		ts.forEachChild(node, visit);
	};
	visit(fn);
	return found;
}

const MAX_ROUNDS = 5;

/**
 * Project functions that send a request whose URL is one of their own
 * parameters: the shared client every action goes through, and any function
 * that passes its own URL parameter on to it. Recognised by that flow of data,
 * never by what the function is called.
 */
export function findWrappers(context: Context) {
	const wrappers = new Map<string, WrapperSpec>();
	for (let round = 0; round < MAX_ROUNDS; round++) if (!addWrappers(context, wrappers)) break;
	return wrappers;
}

/** One pass over every function; true when it found a client the earlier passes had not. */
function addWrappers(context: Context, wrappers: Map<string, WrapperSpec>) {
	let added = false;
	for (const facts of context.facts.values())
		for (const declaration of facts.declarations.values()) {
			const fn = asFunction(context.ts, declaration.node);
			const key = fn && functionKey(facts.path, fn);
			const spec = fn && key && !wrappers.has(key) ? wrapperIn(context, facts, fn, wrappers) : null;
			if (key && spec) {
				wrappers.set(key, spec);
				added = true;
			}
		}
	return added;
}

/** The method a direct call makes: named by it (`axios.post`), written in its options, or the default GET when the options say nothing. */
export function primitiveMethod(context: Context, facts: FileFacts, primitive: Primitive) {
	const { ts } = context;
	if (primitive.fixedMethod) return primitive.fixedMethod;
	const options = primitive.kind === "fetch" ? primitive.init : primitive.config;
	const written = methodFrom(context, facts, propertyExpression(ts, options, "method"));
	if (written) return written;
	const stripped = options && strip(ts, options);
	return !stripped || ts.isObjectLiteralExpression(stripped) ? "GET" : null;
}
