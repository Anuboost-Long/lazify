import type * as TS from "typescript";

import type { AtlasNode, HttpRequestInfo } from "./atlas-graph";
import { blocksOf } from "./ts-blocks";
import {
	methodFrom,
	findWrappers,
	primitiveMethod,
	primitiveOf,
	propertyExpression,
	type WrapperSpec,
} from "./http-primitives";
import { asFunction, functionKey, resolveFunction, type FunctionNode, type FunctionRef } from "./ts-callee";
import { strip } from "./ts-constants";
import { addEdge, componentId, nodeIdOf, type Context } from "./ts-context";
import { lineOf, type FileFacts, type TsApi } from "./ts-facts";
import { requestTarget, urlPartsOf } from "./ts-url";

interface Found {
	request: HttpRequestInfo;
	line: number;
}

interface Link {
	key: string;
	line: number;
}

/** Something that makes or forwards requests: a component or screen, a function, or an event handler. */
interface Unit {
	key: string;
	nodeId: string;
	name: string;
	facts: FileFacts;
	line: number;
	/** The function the unit is, read for what its body does. */
	root: TS.Node;
	/** A component or screen: already a node, so it gets edges but no symbol of its own. */
	isOwner: boolean;
	/** The shared client itself: its own `fetch`/axios call is not a request. */
	isWrapper: boolean;
	requests: Found[];
	calls: Link[];
	triggers: Link[];
}

interface Session {
	context: Context;
	wrappers: Map<string, WrapperSpec>;
	units: Map<string, Unit>;
	/** How often each handler id has been issued, so a repeated name gets `#2`, `#3`. */
	issued: Map<string, number>;
	pending: { unit: Unit; root: TS.Node; handlers: Map<TS.Node, Unit> }[];
}

const HANDLER_PROP = /^on[A-Z]/;

function uniqueId(session: Session, base: string) {
	const count = (session.issued.get(base) ?? 0) + 1;
	session.issued.set(base, count);
	return count === 1 ? base : `${base}#${count}`;
}

function newUnit(
	session: Session,
	unit: Omit<Unit, "root" | "requests" | "calls" | "triggers">,
	root: TS.Node,
	handlers = new Map<TS.Node, Unit>(),
) {
	const created: Unit = { ...unit, root, requests: [], calls: [], triggers: [] };
	session.units.set(created.key, created);
	session.pending.push({ unit: created, root, handlers });
	return created;
}

function unitForFunction(session: Session, ref: FunctionRef) {
	const existing = session.units.get(ref.key);
	if (existing) return existing;
	return newUnit(
		session,
		{
			key: ref.key,
			nodeId: `sym:${ref.facts.path}#${ref.name}`,
			name: ref.name,
			facts: ref.facts,
			line: ref.line,
			isOwner: false,
			isWrapper: session.wrappers.has(ref.key),
		},
		ref.node,
	);
}

function foundRequest(facts: FileFacts, call: TS.CallExpression, request: HttpRequestInfo): Found {
	return { request, line: lineOf(facts.source, call) };
}

function directRequest(context: Context, facts: FileFacts, call: TS.CallExpression) {
	const primitive = primitiveOf(context, facts, call);
	if (!primitive) return null;
	const urlExpression = primitive.urlExpression ?? propertyExpression(context.ts, primitive.config, "url");
	const target = urlExpression ? requestTarget(urlPartsOf(context, facts, urlExpression)) : { base: null, path: null };
	return foundRequest(facts, call, { method: primitiveMethod(context, facts, primitive), ...target });
}

function wrappedRequest(context: Context, facts: FileFacts, call: TS.CallExpression, spec: WrapperSpec) {
	const argument = call.arguments[spec.urlArg];
	const urlExpression = spec.urlProp === null ? argument : propertyExpression(context.ts, argument, spec.urlProp);
	const parts = urlExpression ? [...(spec.lead ?? []), ...urlPartsOf(context, facts, urlExpression)] : null;
	const target = parts ? requestTarget(parts) : { base: null, path: null };
	const separateMethod = spec.methodArg === undefined ? null : (call.arguments[spec.methodArg] ?? null);
	const method =
		spec.fixedMethod ??
		(spec.methodProp ? methodFrom(context, facts, propertyExpression(context.ts, argument, spec.methodProp)) : null) ??
		methodFrom(context, facts, separateMethod);
	return foundRequest(facts, call, { method, ...target });
}

/** Inside the shared client, a request whose URL is all unknown is its plumbing, not a call anyone makes. */
function addRequest(unit: Unit, found: Found) {
	if (!(unit.isWrapper && found.request.path === null)) unit.requests.push(found);
}

function recordCall(session: Session, unit: Unit, call: TS.CallExpression) {
	const { context } = session;
	const direct = directRequest(context, unit.facts, call);
	if (direct) {
		addRequest(unit, direct);
		return;
	}
	const ref = resolveFunction(context, unit.facts, call.expression);
	if (ref === "unfollowed") context.unfollowed++;
	if (!ref || ref === "unfollowed") return;

	const spec = session.wrappers.get(ref.key);
	if (spec) addRequest(unit, wrappedRequest(context, unit.facts, call, spec));
	else {
		unitForFunction(session, ref);
		unit.calls.push({ key: ref.key, line: lineOf(unit.facts.source, call) });
	}
}

/** The function inside `useCallback(fn, deps)`, which is the handler the component hands on. */
function callbackFunction(ts: TsApi, initializer: TS.Expression) {
	const value = strip(ts, initializer);
	if (!ts.isCallExpression(value)) return null;
	const callee = ts.isPropertyAccessExpression(value.expression) ? value.expression.name : value.expression;
	const isCallback = ts.isIdentifier(callee) && callee.text === "useCallback";
	return isCallback && value.arguments[0] ? asFunction(ts, value.arguments[0]) : null;
}

/** Functions declared in a component's body, by name: the targets of `onClick={handleSave}`. */
function localFunctions(context: Context, root: TS.Node) {
	const { ts } = context;
	const found = new Map<string, FunctionNode>();
	const visit = (node: TS.Node) => {
		if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
			const fn = asFunction(ts, node.initializer) ?? callbackFunction(ts, node.initializer);
			if (fn) found.set(node.name.text, fn);
		} else if (ts.isFunctionDeclaration(node) && node.name) found.set(node.name.text, node);
		ts.forEachChild(node, visit);
	};
	visit(root);
	return found;
}

function handlerUnit(session: Session, owner: Unit, handler: { name: string; fn: FunctionNode }) {
	const { facts } = owner;
	const line = lineOf(facts.source, handler.fn);
	return newUnit(
		session,
		{
			key: functionKey(facts.path, handler.fn),
			nodeId: uniqueId(session, `handler:${facts.path}#${owner.name}.${handler.name}`),
			name: handler.name,
			facts,
			line,
			isOwner: false,
			isWrapper: false,
		},
		handler.fn,
	);
}

/** The `onX={...}` props of a component, each tied to the function it hands to the event. */
function addHandlers(session: Session, owner: Unit, root: TS.Node, handlers: Map<TS.Node, Unit>) {
	const { context } = session;
	const { ts } = context;
	const locals = localFunctions(context, root);

	const attach = (attribute: TS.JsxAttribute, expression: TS.Expression) => {
		const value = strip(ts, expression);
		const line = lineOf(owner.facts.source, attribute);
		const inline = asFunction(ts, value);
		const local = ts.isIdentifier(value) ? locals.get(value.text) : undefined;
		const fn = inline ?? local;
		if (fn) {
			const name = ts.isIdentifier(value) ? value.text : (attribute.name as TS.Identifier).text;
			const unit = handlers.get(fn) ?? handlerUnit(session, owner, { name, fn });
			handlers.set(fn, unit);
			owner.triggers.push({ key: unit.key, line });
			return;
		}
		const ref = resolveFunction(context, owner.facts, value);
		if (ref && ref !== "unfollowed") {
			unitForFunction(session, ref);
			owner.triggers.push({ key: ref.key, line });
		}
	};
	const visit = (node: TS.Node) => {
		if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && HANDLER_PROP.test(node.name.text)) {
			const initializer = node.initializer;
			const expression = initializer && ts.isJsxExpression(initializer) ? initializer.expression : undefined;
			if (expression) attach(node, expression);
		}
		ts.forEachChild(node, visit);
	};
	visit(root);
}

function walk(session: Session, unit: Unit, root: TS.Node, handlers: Map<TS.Node, Unit>) {
	const { ts } = session.context;
	const visit = (node: TS.Node) => {
		if (node !== root && handlers.has(node)) return;
		if (ts.isCallExpression(node)) recordCall(session, unit, node);
		ts.forEachChild(node, visit);
	};
	visit(root);
}

function addOwnerUnits(session: Session) {
	const { context } = session;
	for (const facts of context.facts.values())
		for (const declaration of facts.declarations.values()) {
			const key = componentId(facts.path, declaration.name);
			if (!declaration.isComponent && !context.screenOf.has(key)) continue;
			const nodeId = nodeIdOf(context, { facts, declaration });
			const handlers = new Map<TS.Node, Unit>();
			const unit = newUnit(
				session,
				{ key, nodeId, name: declaration.name, facts, line: declaration.line, isOwner: true, isWrapper: false },
				declaration.node,
				handlers,
			);
			addHandlers(session, unit, declaration.node, handlers);
		}
}

function drain(session: Session) {
	// The list grows while it is read: walking a unit can add the functions it calls.
	for (const { unit, root, handlers } of session.pending) walk(session, unit, root, handlers);
}

/** Units that make a request or lead to one: start from those that do, then add whatever points at them until nothing changes. */
function reachingUnits(units: Map<string, Unit>) {
	const reaching = new Set([...units.values()].filter((unit) => unit.requests.length > 0).map((unit) => unit.key));
	let grew = true;
	while (grew) {
		grew = false;
		for (const unit of units.values()) {
			if (reaching.has(unit.key)) continue;
			if ([...unit.calls, ...unit.triggers].some((link) => reaching.has(link.key))) {
				reaching.add(unit.key);
				grew = true;
			}
		}
	}
	return reaching;
}

function emitUnit(session: Session, unit: Unit, reaching: Set<string>) {
	const { context } = session;
	const { project } = context.input;
	const common = {
		projectId: project.id,
		language: project.language,
		framework: project.framework,
		confidence: "verified" as const,
	};
	const place = (
		id: string,
		node: Omit<AtlasNode, "id" | "projectId" | "language" | "framework" | "confidence" | "parentId">,
	) => context.nodes.set(id, { id, parentId: `file:${node.path}`, ...node, ...common });

	if (!unit.isOwner) {
		const requestLines = new Set([
			...unit.requests.map((found) => found.line),
			...[...unit.calls, ...unit.triggers].filter((link) => reaching.has(link.key)).map((link) => link.line),
		]);
		const blocks = blocksOf(context.ts, unit.facts.source, unit.root, requestLines);
		place(unit.nodeId, {
			kind: "symbol",
			name: unit.name,
			path: unit.facts.path,
			startLine: unit.line,
			...(blocks.length > 0 ? { blocks } : {}),
		});
	}
	for (const [index, found] of unit.requests.entries()) {
		const id = `call:${unit.nodeId}#${index + 1}`;
		const { method, path } = found.request;
		place(id, {
			kind: "api_client_call",
			name: `${method ?? "?"} ${path ?? "(unresolved)"}`,
			path: unit.facts.path,
			startLine: found.line,
			request: found.request,
		});
		addEdge(context, {
			from: unit.nodeId,
			to: id,
			kind: "requests",
			evidence: { path: unit.facts.path, line: found.line },
		});
	}
	for (const [kind, links] of [
		["calls", unit.calls],
		["triggers", unit.triggers],
	] as const)
		for (const link of links) {
			const target = session.units.get(link.key);
			if (target && reaching.has(target.key))
				addEdge(context, {
					from: unit.nodeId,
					to: target.nodeId,
					kind,
					evidence: { path: unit.facts.path, line: link.line },
				});
		}
}

/**
 * API calls and the code that leads to them. A request is a call to the shared
 * client (found by data flow) or a direct `fetch`/axios call, read where it is
 * made. Functions and handlers become nodes only when they reach a request.
 */
export function addApiCalls(context: Context) {
	const session: Session = {
		context,
		wrappers: findWrappers(context),
		units: new Map(),
		issued: new Map(),
		pending: [],
	};
	addOwnerUnits(session);
	drain(session);
	const reaching = reachingUnits(session.units);
	for (const unit of session.units.values()) if (reaching.has(unit.key)) emitUnit(session, unit, reaching);
}
