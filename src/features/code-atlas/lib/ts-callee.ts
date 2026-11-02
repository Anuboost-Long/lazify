import type * as TS from "typescript";

import { chainOf, resolveChain, strip } from "./ts-constants";
import { locateLocal, type Context } from "./ts-context";
import type { FileFacts, TsApi } from "./ts-facts";

export type FunctionNode = TS.FunctionDeclaration | TS.ArrowFunction | TS.FunctionExpression | TS.MethodDeclaration;

export interface FunctionRef {
	/** File and position of the function itself, so every way of reaching it gives the same key. */
	key: string;
	name: string;
	facts: FileFacts;
	node: FunctionNode;
	line: number;
}

export const functionKey = (path: string, node: TS.Node) => `${path}@${node.pos}`;

export function asFunction(ts: TsApi, node: TS.Node): FunctionNode | null {
	const value = ts.isExpression(node) ? strip(ts, node) : node;
	const isFunction =
		ts.isFunctionDeclaration(value) ||
		ts.isArrowFunction(value) ||
		ts.isFunctionExpression(value) ||
		ts.isMethodDeclaration(value);
	return isFunction ? value : null;
}

function refOf(facts: FileFacts, node: FunctionNode, name: string): FunctionRef {
	return {
		key: functionKey(facts.path, node),
		name,
		facts,
		node,
		line: facts.source.getLineAndCharacterOfPosition(node.getStart(facts.source)).line + 1,
	};
}

function identifierCallee(context: Context, facts: FileFacts, name: string) {
	const located = locateLocal(context, facts, name, 0);
	const fn = located && asFunction(context.ts, located.declaration.node);
	return located && fn ? refOf(located.facts, fn, located.declaration.name) : null;
}

function chainCallee(context: Context, facts: FileFacts, callee: TS.Expression) {
	const chain = chainOf(context.ts, callee);
	if (!chain) return null;
	const resolved = resolveChain(context, facts, callee);
	const isNamespace = facts.imports.get(chain.root)?.imported === "*";
	const fn = resolved && asFunction(context.ts, resolved.node);
	if (resolved && fn)
		return refOf(resolved.facts, fn, isNamespace ? chain.props.join(".") : [chain.root, ...chain.props].join("."));
	// The root is project code but the member can't be followed (a class instance, a computed key).
	const namespace = facts.imports.get(chain.root);
	const isProjectNamespace = namespace?.imported === "*" && context.resolver.resolve(facts.path, namespace.specifier);
	const isProjectRoot = isProjectNamespace || locateLocal(context, facts, chain.root, 0);
	return isProjectRoot ? ("unfollowed" as const) : null;
}

/**
 * The project function a call's callee names, through imports, barrel files,
 * namespace imports and object-literal members. `unfollowed` is project code
 * that can't be traced; null is anything else (packages, builtins, locals).
 */
export function resolveFunction(
	context: Context,
	facts: FileFacts,
	callee: TS.Expression,
): FunctionRef | "unfollowed" | null {
	const value = strip(context.ts, callee);
	if (context.ts.isIdentifier(value)) return identifierCallee(context, facts, value.text);
	return context.ts.isPropertyAccessExpression(value) ? chainCallee(context, facts, value) : null;
}
