import type * as TS from "typescript";

import type { BodyBlock } from "./atlas-graph";
import { addFound, MAX_BLOCKS, type Found } from "./body-blocks";
import { lineOf, type TsApi } from "./ts-facts";

const STATE_SETTER = /\[\s*\w+\s*,\s*(\w+)\s*\]\s*=\s*(?:React\.)?use(?:State|Reducer)/g;
const FETCH_CALLEE = /^(?:fetch|\$fetch|axios(?:\..+)?)$/;
const STORAGE_HOLDER = /^(?:localStorage|sessionStorage|AsyncStorage|SecureStore|Cookies|cookies)\./;
const STORAGE_WRITES = new Set(["setItem", "removeItem", "clear", "multiSet", "setItemAsync", "deleteItemAsync", "set", "remove"]);
const NAVIGATE_CALLEE = /^(?:navigate|redirect|permanentRedirect|notFound|(?:router|history|navigation)\.(?:push|replace|back|reset|navigate|refresh))$/;
const NOTIFY_CALLEE = /^(?:toast|message|notification|Alert\.alert|alert|enqueueSnackbar|Swal\.fire|notify|\w*(?:Popup|Modal|Dialog))(?:\.|$)/;
const AUTH_CALLEE = /^(?:hasPermission|checkPermission|isAuthenticated|getSession|getToken|verifyToken|can)$/;
const VALIDATE_CALLEE = /(?:^|\.)(?:validate\w*|safeParse|validateFields|trigger)$|[Ss]chema\.parse$/;
const GUARD_AUTH_TEXT = /permission|isAuthenticated|session|\brole\b|isLoggedIn/i;
const GUARD_VALIDATE_TEXT = /valid|\berrors\b|isEmpty|\.trim\(\)/i;

interface CallPart {
	callee: string;
	name: string;
	line: number;
	/** The first argument when it is a plain string: a path, a storage key. */
	text?: string;
}

function walk(node: TS.Node, visit: (node: TS.Node) => void) {
	visit(node);
	node.forEachChild((child) => walk(child, visit));
}

function bodyOf(ts: TsApi, root: TS.Node): TS.Node | null {
	if (ts.isVariableDeclaration(root)) return root.initializer ? bodyOf(ts, root.initializer) : null;
	return ts.isFunctionLike(root) && "body" in root && root.body ? root.body : null;
}

function statementsOf(ts: TsApi, node: TS.Node): TS.Node[] {
	if (ts.isBlock(node)) return node.statements.flatMap((statement) => statementsOf(ts, statement));
	if (ts.isTryStatement(node))
		return [...statementsOf(ts, node.tryBlock), ...(node.catchClause ? statementsOf(ts, node.catchClause.block) : [])];
	return [node];
}

function exits(ts: TsApi, node: TS.Node) {
	let found = false;
	walk(node, (inner) => {
		if (ts.isReturnStatement(inner) || ts.isThrowStatement(inner)) found = true;
	});
	return found;
}

const ANSWER: Found = { kind: "answer", confidence: "verified" };

const isMarkup = (ts: TsApi, node: TS.Node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node);

/** What a statement hands back: a `return`'s value, or an arrow function's expression body. */
function valueOf(ts: TsApi, statement: TS.Node) {
	if (ts.isReturnStatement(statement)) return statement.expression;
	return ts.isExpression(statement) ? statement : undefined;
}

/** The jobs of one function body, read from well-known calls and names. `requestLines` are the lines where the analyzer found an API request or a call to a function that makes one. */
export function blocksOf(
	ts: TsApi,
	source: TS.SourceFile,
	root: TS.Node,
	requestLines: ReadonlySet<number>,
): BodyBlock[] {
	const body = bodyOf(ts, root);
	if (!body) return [];
	const setters = new Set([...source.text.matchAll(STATE_SETTER)].map((match) => match[1]));

	const callsIn = (statement: TS.Node): CallPart[] => {
		const calls: CallPart[] = [];
		walk(statement, (inner) => {
			if (!ts.isCallExpression(inner)) return;
			const callee = inner.expression.getText(source).replace(/\?\./g, ".");
			const [first] = inner.arguments;
			calls.push({
				callee,
				name: callee.slice(callee.lastIndexOf(".") + 1),
				line: lineOf(source, inner),
				text: first && ts.isStringLiteralLike(first) ? first.text : undefined,
			});
		});
		return calls;
	};

	const effectOf = (call: CallPart): Found | null => {
		if (requestLines.has(call.line) || FETCH_CALLEE.test(call.callee)) return { kind: "call_out", confidence: "verified" };
		if (STORAGE_HOLDER.test(call.callee) && STORAGE_WRITES.has(call.name))
			return { kind: "store_local", confidence: "verified", subject: call.text };
		return null;
	};

	const reactionOf = (call: CallPart): Found | null => {
		if (NAVIGATE_CALLEE.test(call.callee)) return { kind: "navigate", confidence: "verified", subject: call.text };
		if (NOTIFY_CALLEE.test(call.callee)) return { kind: "notify", confidence: "verified" };
		if (setters.has(call.name)) return { kind: "update_state", confidence: "verified", subject: call.name.slice(3) || undefined };
		if (/^set[A-Z]/.test(call.name) || call.name === "dispatch")
			return { kind: "update_state", confidence: "inferred", subject: call.name.slice(3) || undefined };
		return null;
	};

	const checkOf = (call: CallPart): Found | null => {
		if (AUTH_CALLEE.test(call.callee)) return { kind: "auth", confidence: "inferred" };
		if (VALIDATE_CALLEE.test(call.callee)) return { kind: "validate", confidence: "verified" };
		if (STORAGE_HOLDER.test(call.callee) && call.name.startsWith("get")) return { kind: "load", confidence: "verified", subject: call.text };
		return null;
	};

	const buildsValue = (statement: TS.Node) => {
		if (!ts.isVariableStatement(statement)) return false;
		return statement.declarationList.declarations.some((declaration) => {
			const value = declaration.initializer;
			return (
				value !== undefined &&
				(ts.isObjectLiteralExpression(value) ||
					(ts.isNewExpression(value) && /^(?:FormData|URLSearchParams)$/.test(value.expression.getText(source))))
			);
		});
	};

	const signalOf = (statement: TS.Node): Found | null => {
		const calls = callsIn(statement);
		for (const rule of [effectOf, reactionOf, checkOf]) {
			const found = calls.map(rule).find(Boolean);
			if (found) return found;
		}
		return buildsValue(statement) ? { kind: "build", confidence: "verified" } : null;
	};

	const guardOf = (statement: TS.Node): Found[] | null => {
		if (ts.isThrowStatement(statement)) return [{ kind: "guard", confidence: "verified" }];
		if (!ts.isIfStatement(statement) || !exits(ts, statement.thenStatement)) return null;
		const condition = statement.expression.getText(source);
		if (GUARD_AUTH_TEXT.test(condition)) return [{ kind: "auth", confidence: "inferred" }];
		if (GUARD_VALIDATE_TEXT.test(condition)) return [{ kind: "validate", confidence: "inferred" }];
		return [{ kind: "guard", confidence: "verified" }];
	};

	const classify = (statement: TS.Node): Found[] => {
		const guard = guardOf(statement);
		if (guard) return guard;
		const signal = signalOf(statement);
		const value = valueOf(ts, statement);
		if (!value) return signal ? [signal] : [];
		if (signal && !ts.isReturnStatement(statement)) return [signal];
		const effect = signal && (signal.kind === "call_out" || signal.kind === "store_local") ? [signal] : [];
		return isMarkup(ts, value) ? effect : [...effect, ANSWER];
	};

	const blocks: BodyBlock[] = [];
	for (const statement of statementsOf(ts, body)) {
		const startLine = lineOf(source, statement);
		const endLine = source.getLineAndCharacterOfPosition(statement.getEnd()).line + 1;
		for (const found of classify(statement)) addFound(blocks, found, startLine, endLine);
	}
	return blocks.slice(0, MAX_BLOCKS);
}
