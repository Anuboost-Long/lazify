import type { Node } from "@vscode/tree-sitter-wasm";

import type { BlockKind, BodyBlock, Confidence } from "./atlas-graph";

const MAX_BLOCKS = 8;

const descendants = (node: Node, type: string): Node[] =>
	node.descendantsOfType(type).filter((child): child is Node => child !== null);

const named = (node: Node): Node[] => node.namedChildren.filter((child): child is Node => child !== null);

const DATA_WRITES = new Set([
	"Add",
	"AddAsync",
	"AddRange",
	"AddRangeAsync",
	"Update",
	"UpdateRange",
	"Remove",
	"RemoveRange",
]);
const DATA_READS = new Set([
	"Find",
	"First",
	"FirstOrDefault",
	"Single",
	"SingleOrDefault",
	"ToList",
	"ToArray",
	"Any",
	"Count",
]);
const HTTP_CALLS = new Set([
	"GetAsync",
	"PostAsync",
	"PutAsync",
	"PatchAsync",
	"DeleteAsync",
	"GetStringAsync",
	"GetFromJsonAsync",
	"PostAsJsonAsync",
	"PutAsJsonAsync",
]);
const DATA_HOLDER = /^_?(db|context|ctx|repo|repository|uow|unitofwork)/i;
const HTTP_HOLDER = /http|client|rest/i;
const WRITE_PREFIX = /^(Insert|Delete|Save|Create|Persist)(?=[A-Z])/;
const READ_PREFIX = /^(Get|Load|Fetch|Find|Query|Read|List)(?=[A-Z])/;
const NOTIFY_PREFIX = /^(Send|Publish|Notify|Enqueue|Emit|Dispatch)(?=[A-Z])/;
const MAPPING_NAME = /^(Map|Select|ProjectTo|Convert|To\w*(Dto|Model|Response|Result|View))/;
const AUTH_TEXT =
	/\bUser\.(Identity|Claims|IsInRole|FindFirst)|IsInRole\(|HasClaim\(|HasPermission\(|CheckPermission\(/;
const VALIDATE_TEXT = /ModelState\.IsValid|\bValidate\w*\(|\.IsValid\b|IsNullOrEmpty|IsNullOrWhiteSpace/;
const VALIDATE_CALL_TEXT = /ModelState\.IsValid|\bValidate\w*\(/;

interface Found {
	kind: BlockKind;
	confidence: Confidence;
	subject?: string;
}

interface CallPart {
	name: string;
	receiver: string[];
}

const callsIn = (statement: Node): CallPart[] =>
	descendants(statement, "invocation_expression").flatMap((call) => {
		const target = call.childForFieldName("function");
		if (!target) return [];
		const head = target.text.split(/[(<]/)[0];
		const parts = head.split(".").map((part) => part.trim()).filter((part) => /^\w+$/.test(part));
		const name = (target.childForFieldName("name") ?? target).text.split(/[(<]/)[0].trim();
		const chained = head.length < target.text.trim().length;
		return [{ name, receiver: chained ? parts : parts.slice(0, -1) }];
	});

const holdsData = (call: CallPart) => call.receiver.some((part) => DATA_HOLDER.test(part));

const subjectOf = (call: CallPart) => {
	const held = call.receiver.findIndex((part) => DATA_HOLDER.test(part));
	return call.receiver[held + 1] ?? (held === -1 ? call.receiver.at(-1) : undefined);
};

const withoutPrefix = (name: string, prefix: RegExp) => name.replace(prefix, "").replace(/Async$/, "") || undefined;

function savedBy(call: CallPart): Found | null {
	if (call.name.startsWith("SaveChanges")) return { kind: "save", confidence: "verified" };
	if (DATA_WRITES.has(call.name) && call.receiver.length >= 2 && holdsData(call))
		return { kind: "save", confidence: "inferred", subject: subjectOf(call) };
	if (WRITE_PREFIX.test(call.name) && call.receiver.length > 0)
		return { kind: "save", confidence: "inferred", subject: withoutPrefix(call.name, WRITE_PREFIX) };
	return null;
}

function loadedBy(call: CallPart): Found | null {
	const async = call.name.endsWith("Async");
	const base = call.name.replace(/Async$/, "");
	if (DATA_READS.has(base) && (async || holdsData(call)))
		return { kind: "load", confidence: async ? "verified" : "inferred", subject: subjectOf(call) };
	if (READ_PREFIX.test(call.name) && call.receiver.length > 0)
		return { kind: "load", confidence: "inferred", subject: withoutPrefix(call.name, READ_PREFIX) };
	return null;
}

function reachesOut(call: CallPart): Found | null {
	if (HTTP_CALLS.has(call.name)) return { kind: "call_out", confidence: "verified" };
	if (call.name === "SendAsync" && call.receiver.some((part) => HTTP_HOLDER.test(part)))
		return { kind: "call_out", confidence: "verified" };
	return null;
}

function notifiedBy(call: CallPart): Found | null {
	return NOTIFY_PREFIX.test(call.name) && call.receiver.length > 0
		? { kind: "notify", confidence: "inferred", subject: withoutPrefix(call.name, NOTIFY_PREFIX) }
		: null;
}

const SIDE_EFFECTS = [savedBy, reachesOut, notifiedBy];

function buildsResult(statement: Node, calls: CallPart[]): Found | null {
	const assigned = statement.type === "local_declaration_statement" || named(statement)[0]?.type === "assignment_expression";
	const creates = [...descendants(statement, "object_creation_expression"), ...descendants(statement, "anonymous_object_creation_expression")];
	const initialised = creates.some((create) => create.type === "anonymous_object_creation_expression" || create.text.includes("{"));
	return (assigned && initialised) || calls.some((call) => MAPPING_NAME.test(call.name))
		? { kind: "build", confidence: "verified" }
		: null;
}

function signalsOf(statement: Node): Found | null {
	const calls = callsIn(statement);
	for (const rule of SIDE_EFFECTS) {
		const found = calls.map(rule).find(Boolean);
		if (found) return found;
	}
	if (AUTH_TEXT.test(statement.text)) return { kind: "auth", confidence: "verified" };
	if (VALIDATE_CALL_TEXT.test(statement.text)) return { kind: "validate", confidence: "verified" };
	for (const call of calls) {
		const found = loadedBy(call);
		if (found) return found;
	}
	return buildsResult(statement, calls);
}

const exits = (node: Node) =>
	node.type === "return_statement" ||
	node.type === "throw_statement" ||
	descendants(node, "return_statement").length > 0 ||
	descendants(node, "throw_statement").length > 0 ||
	descendants(node, "throw_expression").length > 0;

function classify(statement: Node): Found[] {
	if (statement.type === "if_statement") {
		const condition = statement.childForFieldName("condition")?.text ?? "";
		const consequence = statement.childForFieldName("consequence");
		if (consequence && exits(consequence)) {
			if (AUTH_TEXT.test(condition)) return [{ kind: "auth", confidence: "verified" }];
			if (VALIDATE_TEXT.test(condition)) return [{ kind: "validate", confidence: "verified" }];
			return [{ kind: "guard", confidence: "verified" }];
		}
	}
	if (statement.type === "throw_statement") return [{ kind: "guard", confidence: "verified" }];
	const signal = signalsOf(statement);
	if (statement.type === "return_statement" || statement.type === "arrow_expression_clause") {
		const before = signal && signal.kind !== "build" && (signal.kind !== "load" || signal.confidence === "verified") ? [signal] : [];
		return [...before, { kind: "answer", confidence: "verified" }];
	}
	return signal ? [signal] : [];
}

const WRAPPERS = new Set(["try_statement", "using_statement", "lock_statement", "checked_statement"]);

function statementsOf(node: Node): Node[] {
	if (node.type === "block") return named(node).flatMap(statementsOf);
	if (!WRAPPERS.has(node.type)) return [node];
	const inner = node.childForFieldName("body") ?? named(node).find((child) => child.type === "block");
	return inner ? statementsOf(inner) : [node];
}

/**
 * The jobs a method body does, in order: statements are classified from the syntax or a
 * well-known name, and neighbours doing the same job become one block. Statements that
 * say nothing about their job are left out rather than guessed.
 */
export function blocksOf(body: Node | null): BodyBlock[] {
	if (!body) return [];
	const blocks: BodyBlock[] = [];
	for (const statement of statementsOf(body)) {
		const startLine = statement.startPosition.row + 1;
		const endLine = statement.endPosition.row + 1;
		for (const found of classify(statement)) {
			const last = blocks.at(-1);
			if (last?.kind === found.kind) {
				last.endLine = endLine;
				last.subject ??= found.subject;
				if (found.confidence === "verified") last.confidence = "verified";
			} else {
				blocks.push({
					kind: found.kind,
					startLine,
					endLine,
					confidence: found.confidence,
					...(found.subject ? { subject: found.subject } : {}),
				});
			}
		}
	}
	return blocks.slice(0, MAX_BLOCKS);
}
