import type * as TS from "typescript";

import type { HttpRequestInfo } from "./atlas-graph";
import { resolveFunction, type FunctionNode } from "./ts-callee";
import { resolveChain, strip } from "./ts-constants";
import type { Context } from "./ts-context";
import type { FileFacts, TsApi } from "./ts-facts";

export type UrlPart = { kind: "text"; value: string } | { kind: "env"; name: string } | { kind: "hole"; name: string };

/** Values bound to a function's parameters while its body is read at one call site. */
type Scope = Map<string, UrlPart[]>;

const MAX_HOPS = 8;
/** String methods that only trim or re-case what the URL already says. */
const KEEPS_PARTS = new Set(["replace", "trim", "trimEnd", "trimStart", "toLowerCase", "toUpperCase"]);

const text = (value: string): UrlPart[] => (value ? [{ kind: "text", value }] : []);
const hole = (name: string): UrlPart[] => [{ kind: "hole", name }];

function holeName(ts: TsApi, expression: TS.Expression) {
	if (ts.isIdentifier(expression)) return expression.text;
	return ts.isPropertyAccessExpression(expression) ? expression.name.text : "?";
}

/** `process.env.X` and `import.meta.env.X`: the name only. The value is never read. */
function envName(ts: TsApi, expression: TS.Expression) {
	if (!ts.isPropertyAccessExpression(expression)) return null;
	const owner = expression.expression;
	if (!ts.isPropertyAccessExpression(owner) || owner.name.text !== "env") return null;
	const isProcess = ts.isIdentifier(owner.expression) && owner.expression.text === "process";
	const isMeta = ts.isMetaProperty(owner.expression);
	return isProcess || isMeta ? expression.name.text : null;
}

function merged(parts: UrlPart[]): UrlPart[] {
	return parts.reduce<UrlPart[]>((all, part) => {
		const last = all.at(-1);
		if (last?.kind === "text" && part.kind === "text")
			return [...all.slice(0, -1), { kind: "text", value: last.value + part.value }];
		return [...all, part];
	}, []);
}

function templateParts(context: Context, facts: FileFacts, node: TS.TemplateExpression, scope: Scope, hops: number) {
	const parts = [...text(node.head.text)];
	for (const span of node.templateSpans)
		parts.push(...urlPartsOf(context, facts, span.expression, scope, hops + 1), ...text(span.literal.text));
	return merged(parts);
}

function binaryParts(context: Context, facts: FileFacts, node: TS.BinaryExpression, scope: Scope, hops: number) {
	const { ts } = context;
	const left = urlPartsOf(context, facts, node.left, scope, hops + 1);
	switch (node.operatorToken.kind) {
		case ts.SyntaxKind.PlusToken:
			return merged([...left, ...urlPartsOf(context, facts, node.right, scope, hops + 1)]);
		case ts.SyntaxKind.QuestionQuestionToken:
		case ts.SyntaxKind.BarBarToken:
			// `process.env.X ?? ""`: the variable is the value that matters.
			return left.every((part) => part.kind === "hole")
				? urlPartsOf(context, facts, node.right, scope, hops + 1)
				: left;
		default:
			return hole("?");
	}
}

function bodyExpression(ts: TsApi, fn: FunctionNode): TS.Expression | null {
	const { body } = fn;
	if (!body) return null;
	if (!ts.isBlock(body)) return body;
	const [only] = body.statements;
	return body.statements.length === 1 && ts.isReturnStatement(only) ? (only.expression ?? null) : null;
}

/** A call to a project function that is one expression: its body, read with the arguments in place of the parameters. */
function callParts(context: Context, facts: FileFacts, node: TS.CallExpression, scope: Scope, hops: number) {
	const { ts } = context;
	const callee = strip(ts, node.expression);
	if (ts.isPropertyAccessExpression(callee) && KEEPS_PARTS.has(callee.name.text))
		return urlPartsOf(context, facts, callee.expression, scope, hops + 1);

	const ref = resolveFunction(context, facts, node.expression);
	const body = ref && ref !== "unfollowed" ? bodyExpression(ts, ref.node) : null;
	if (!ref || ref === "unfollowed" || !body) return hole(holeName(ts, callee));

	const inner: Scope = new Map();
	ref.node.parameters.forEach((parameter, index) => {
		const argument = node.arguments[index];
		const name = ts.isIdentifier(parameter.name) ? parameter.name.text : null;
		if (name) inner.set(name, argument ? urlPartsOf(context, facts, argument, scope, hops + 1) : hole(name));
	});
	return urlPartsOf(context, ref.facts, body, inner, hops + 1);
}

function referenceParts(context: Context, facts: FileFacts, node: TS.Expression, scope: Scope, hops: number) {
	const { ts } = context;
	const env = envName(ts, node);
	if (env) return [{ kind: "env", name: env } satisfies UrlPart];
	if (ts.isIdentifier(node) && scope.has(node.text)) return scope.get(node.text) ?? hole(node.text);

	const resolved = resolveChain(context, facts, node);
	if (!resolved || ts.isArrowFunction(resolved.node) || ts.isFunctionExpression(resolved.node))
		return hole(holeName(ts, node));
	return urlPartsOf(context, resolved.facts, resolved.node as TS.Expression, new Map(), hops + 1);
}

/**
 * What a URL expression says, in order: literal text, the name of an env
 * variable, or a hole for what only the running program knows. Constants,
 * object properties and one-expression helper functions (`byEndpoint("Path")`)
 * are read through imports; nothing is guessed.
 */
export function urlPartsOf(
	context: Context,
	facts: FileFacts,
	expression: TS.Expression,
	scope: Scope = new Map(),
	hops = 0,
): UrlPart[] {
	const { ts } = context;
	if (hops > MAX_HOPS) return hole("?");
	const value = strip(ts, expression);
	if (ts.isStringLiteralLike(value)) return text(value.text);
	if (ts.isTemplateExpression(value)) return templateParts(context, facts, value, scope, hops);
	if (ts.isBinaryExpression(value)) return binaryParts(context, facts, value, scope, hops);
	if (ts.isCallExpression(value)) return callParts(context, facts, value, scope, hops);
	return referenceParts(context, facts, value, scope, hops);
}

const ORIGIN = /^https?:\/\/[^/]+/;

function written(part: UrlPart) {
	switch (part.kind) {
		case "text":
			return part.value;
		case "env":
			return `{env:${part.name}}`;
		case "hole":
			return `{${part.name}}`;
	}
}

function pathOf(parts: UrlPart[]) {
	const joined = parts.map(written).join("");
	return parts.some((part) => part.kind === "text") && joined ? joined : null;
}

/** Splits a URL into the host it comes from and the path after it. */
export function requestTarget(urlParts: UrlPart[]): Pick<HttpRequestInfo, "base" | "path"> {
	const parts = merged(urlParts);
	const [first, ...rest] = parts;
	if (first?.kind === "env") return { base: { env: first.name }, path: pathOf(rest) };
	const origin = first?.kind === "text" ? ORIGIN.exec(first.value)?.[0] : undefined;
	if (first?.kind === "text" && origin)
		return { base: { literal: origin }, path: pathOf(merged([...text(first.value.slice(origin.length)), ...rest])) };
	return { base: null, path: pathOf(parts) };
}
