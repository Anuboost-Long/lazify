import type * as TS from "typescript";

import { locate, locateLocal, type Context } from "./ts-context";
import type { FileFacts, TsApi } from "./ts-facts";

const MAX_HOPS = 6;

export function strip(ts: TsApi, expression: TS.Expression) {
	let current = expression;
	while (
		ts.isParenthesizedExpression(current) ||
		ts.isAsExpression(current) ||
		ts.isSatisfiesExpression(current) ||
		ts.isNonNullExpression(current)
	)
		current = current.expression;
	return current;
}

/** `A.b.c` or `A.b[401]` as its root name and the properties after it; null for anything else. */
export function chainOf(ts: TsApi, expression: TS.Expression): { root: string; props: string[] } | null {
	const props: string[] = [];
	let current = expression;
	for (;;) {
		if (ts.isPropertyAccessExpression(current)) props.unshift(current.name.text);
		else if (
			ts.isElementAccessExpression(current) &&
			(ts.isStringLiteralLike(current.argumentExpression) || ts.isNumericLiteral(current.argumentExpression))
		)
			props.unshift(current.argumentExpression.text);
		else break;
		current = strip(ts, current.expression);
	}
	return ts.isIdentifier(current) ? { root: current.text, props } : null;
}

/** The member `name` of an object literal, or the static method of a class. */
export function propertyValue(ts: TsApi, object: TS.Node, name: string) {
	if (ts.isClassDeclaration(object) || ts.isClassExpression(object)) {
		const method = object.members.find(
			(member) =>
				ts.isMethodDeclaration(member) &&
				(ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Static) !== 0 &&
				(ts.isIdentifier(member.name) || ts.isStringLiteralLike(member.name)) &&
				member.name.text === name,
		);
		return method ?? null;
	}
	if (!ts.isObjectLiteralExpression(object)) return null;
	const property = object.properties.find(
		(candidate) =>
			(ts.isPropertyAssignment(candidate) || ts.isShorthandPropertyAssignment(candidate)) &&
			(ts.isIdentifier(candidate.name) ||
				ts.isStringLiteralLike(candidate.name) ||
				ts.isNumericLiteral(candidate.name)) &&
			candidate.name.text === name,
	);
	if (property && ts.isShorthandPropertyAssignment(property)) return property.name;
	return property && ts.isPropertyAssignment(property) ? property.initializer : null;
}

interface Place {
	facts: FileFacts;
	node: TS.Node;
}

/** A bare name (a shorthand member, an alias) stands for its declaration; anything else is already the value. */
function settle(context: Context, place: Place): Place {
	let current = place;
	for (let hops = 0; hops < 4 && context.ts.isIdentifier(current.node); hops++) {
		const located = locateLocal(context, current.facts, current.node.text, 0);
		if (!located) return current;
		current = { facts: located.facts, node: located.declaration.node };
	}
	return current;
}

/** Walks `props` down object literals (and static class members) from `start`; null when a step isn't one. */
function descend(context: Context, start: Place, props: string[]) {
	const { ts } = context;
	let current = settle(context, start);
	for (const name of props) {
		const step = propertyValue(ts, strip(ts, current.node as TS.Expression), name);
		if (!step) return null;
		current = settle(context, { facts: current.facts, node: step });
	}
	return current;
}

/**
 * The expression `A.b.c` (or `ns.name`, for a namespace import) stands for in
 * project code, with the facts of the file it is written in.
 */
export function resolveChain(context: Context, facts: FileFacts, expression: TS.Expression): Place | null {
	const chain = chainOf(context.ts, expression);
	if (!chain) return null;

	const binding = facts.imports.get(chain.root);
	if (binding?.imported === "*" && chain.props.length > 0) {
		const file = context.resolver.resolve(facts.path, binding.specifier);
		const exported = file && locate(context, file, chain.props[0]);
		return exported
			? descend(context, { facts: exported.facts, node: exported.declaration.node }, chain.props.slice(1))
			: null;
	}
	const located = locateLocal(context, facts, chain.root, 0);
	return located ? descend(context, { facts: located.facts, node: located.declaration.node }, chain.props) : null;
}

function referenceValue(context: Context, facts: FileFacts, expression: TS.Expression, hops: number) {
	const resolved = resolveChain(context, facts, expression);
	return resolved && evaluateString(context, resolved.facts, resolved.node as TS.Expression, hops + 1);
}

/** `text.slice(1)`: the one string method whose result the source alone settles, and only with literal numbers. */
function slicedValue(context: Context, facts: FileFacts, call: TS.CallExpression, hops: number) {
	const { ts } = context;
	if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== "slice") return null;
	const numbers = call.arguments.flatMap((argument) => (ts.isNumericLiteral(argument) ? [Number(argument.text)] : []));
	if (numbers.length === 0 || numbers.length > 2 || numbers.length !== call.arguments.length) return null;
	const base = evaluateString(context, facts, call.expression.expression, hops + 1);
	const [start, end] = numbers;
	return base === null ? null : base.slice(start, end);
}

/**
 * The text of a string expression when the source settles it: a literal, a
 * template of literals, or a constant (or a property of an object constant)
 * reached through imports. Anything computed at run time is null.
 */
export function evaluateString(context: Context, facts: FileFacts, expression: TS.Expression, hops = 0): string | null {
	const { ts } = context;
	if (hops > MAX_HOPS) return null;
	const value = strip(ts, expression);
	if (ts.isStringLiteralLike(value)) return value.text;
	if (ts.isTemplateExpression(value)) {
		let text = value.head.text;
		for (const span of value.templateSpans) {
			const part = evaluateString(context, facts, span.expression, hops + 1);
			if (part === null) return null;
			text += part + span.literal.text;
		}
		return text;
	}
	if (ts.isCallExpression(value)) return slicedValue(context, facts, value, hops);
	return referenceValue(context, facts, value, hops);
}
