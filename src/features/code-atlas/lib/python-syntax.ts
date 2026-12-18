import type { Node, Parser } from "@vscode/tree-sitter-wasm";

/** Just enough of a Python expression to read URL configuration: strings, dotted names, calls, lists and dicts of strings. */
export type PyExpr =
	| { kind: "str"; value: string }
	| { kind: "name"; name: string }
	| { kind: "call"; callee: PyExpr; args: PyExpr[]; kwargs: Record<string, PyExpr>; line: number }
	| { kind: "list"; items: PyExpr[] }
	| { kind: "dict"; entries: Record<string, PyExpr> }
	/** `a + b`: the parts in order, so `urlpatterns = [...] + router.urls` can be read. */
	| { kind: "concat"; parts: PyExpr[] }
	| { kind: "lambda" }
	| { kind: "other" };

const OTHER: PyExpr = { kind: "other" };
const MAX_DEPTH = 8;

export interface PyImport {
	/** The name the file uses: `views` for `from accounts import views`, `X` for `from a import X`, `b` for `import a.b as b`. */
	local: string;
	/** The module imported from, or imported itself. */
	module: string;
	/** What was taken from the module; null for a plain `import module`. */
	name: string | null;
	/** Leading dots of a relative import. */
	level: number;
}

export interface PyDecorator {
	name: string;
	args: PyExpr[];
	kwargs: Record<string, PyExpr>;
	line: number;
}

export interface PyParam {
	name: string;
	/** The annotation when it is a plain dotted name: `User` in `user: User`. */
	type: string | null;
}

/**
 * A name a function body binds. `chain` is the callee chain of the call it is
 * assigned from (`["User", "objects", "get"]`), null for anything else. `unpacked`
 * marks `a, b = call()`, where only the first name is read from the call.
 */
export interface PyLocal {
	name: string;
	chain: string[] | null;
	unpacked: boolean;
	line: number;
}

/** A call written in a function body. `chain` is the callee read left to right: `["Model", "objects", "filter"]`; `"()"` marks a call whose result is used next. */
export interface PyCall {
	chain: string[];
	line: number;
}

export interface PyFunction {
	name: string;
	line: number;
	decorators: PyDecorator[];
	calls: PyCall[];
	params: PyParam[];
	locals: PyLocal[];
}

export interface PyClass {
	name: string;
	line: number;
	/** Dotted names as written: `viewsets.ModelViewSet`. */
	bases: string[];
	/** Class-level `name = value` assignments: `permission_classes`, `queryset`, `serializer_class`. */
	attributes: Record<string, PyExpr>;
	/** Assignments in a nested `class Meta`: `model`, `fields`. */
	meta: Record<string, PyExpr>;
	methods: PyFunction[];
}

export interface PyAssignment {
	name: string;
	value: PyExpr;
	line: number;
	/** `urlpatterns += [...]` adds to what is already there. */
	adds: boolean;
}

export interface PyFileFacts {
	imports: PyImport[];
	classes: PyClass[];
	functions: PyFunction[];
	/** Module-level assignments, including those under `if` blocks. */
	assignments: PyAssignment[];
	/** Module-level calls on their own line: `router.register(...)`. */
	statements: Extract<PyExpr, { kind: "call" }>[];
}

const lineOf = (node: Node) => node.startPosition.row + 1;

const named = (node: Node | null | undefined): Node[] =>
	(node?.namedChildren ?? []).filter((child): child is Node => child !== null);

function stringOf(node: Node): PyExpr {
	const parts = named(node);
	if (parts.some((part) => part.type === "interpolation")) return OTHER;
	return {
		kind: "str",
		value: parts
			.filter((part) => part.type === "string_content")
			.map((part) => part.text)
			.join(""),
	};
}

function dottedOf(node: Node): string | null {
	if (node.type === "identifier") return node.text;
	if (node.type !== "attribute") return null;
	const object = node.childForFieldName("object");
	const attribute = node.childForFieldName("attribute");
	const inner = object ? dottedOf(object) : null;
	return inner && attribute ? `${inner}.${attribute.text}` : null;
}

function callOf(node: Node, depth: number): PyExpr {
	const callee = node.childForFieldName("function");
	if (!callee) return OTHER;
	const args: PyExpr[] = [];
	const kwargs: Record<string, PyExpr> = {};
	for (const argument of named(node.childForFieldName("arguments"))) {
		if (argument.type === "keyword_argument") {
			const key = argument.childForFieldName("name");
			const value = argument.childForFieldName("value");
			if (key && value) kwargs[key.text] = exprOf(value, depth + 1);
		} else if (argument.type !== "comment") args.push(exprOf(argument, depth + 1));
	}
	return { kind: "call", callee: exprOf(callee, depth + 1), args, kwargs, line: lineOf(node) };
}

function dictOf(node: Node, depth: number): PyExpr {
	const entries: Record<string, PyExpr> = {};
	for (const pair of named(node).filter((child) => child.type === "pair")) {
		const key = pair.childForFieldName("key");
		const value = pair.childForFieldName("value");
		const text = key?.type === "string" ? stringOf(key) : OTHER;
		if (text.kind === "str" && value) entries[text.value] = exprOf(value, depth + 1);
	}
	return { kind: "dict", entries };
}

export function exprOf(node: Node, depth = 0): PyExpr {
	if (depth > MAX_DEPTH) return OTHER;
	switch (node.type) {
		case "string":
			return stringOf(node);
		case "identifier":
		case "attribute": {
			const name = dottedOf(node);
			return name ? { kind: "name", name } : OTHER;
		}
		case "true":
		case "false":
			return { kind: "name", name: node.type === "true" ? "True" : "False" };
		case "call":
			return callOf(node, depth);
		case "list":
		case "tuple":
			return { kind: "list", items: named(node).map((item) => exprOf(item, depth + 1)) };
		case "dictionary":
			return dictOf(node, depth);
		case "lambda":
			return { kind: "lambda" };
		case "binary_operator": {
			const left = node.childForFieldName("left");
			const right = node.childForFieldName("right");
			if (node.childForFieldName("operator")?.text !== "+" || !left || !right) return OTHER;
			const parts = [exprOf(left, depth + 1), exprOf(right, depth + 1)];
			return { kind: "concat", parts: parts.flatMap((part) => (part.kind === "concat" ? part.parts : [part])) };
		}
		case "parenthesized_expression": {
			const [inner] = named(node);
			return inner ? exprOf(inner, depth + 1) : OTHER;
		}
		default:
			return OTHER;
	}
}

function importsOf(node: Node): PyImport[] {
	const entries = (list: Node[], base: { module: string; level: number } | null): PyImport[] =>
		list.flatMap((item): PyImport[] => {
			const target = item.type === "aliased_import" ? item.childForFieldName("name") : item;
			const alias = item.type === "aliased_import" ? item.childForFieldName("alias") : null;
			if (target?.type !== "dotted_name") return [];
			if (base)
				return [{ local: alias?.text ?? target.text, module: base.module, name: target.text, level: base.level }];
			return [{ local: alias?.text ?? target.text, module: target.text, name: null, level: 0 }];
		});
	if (node.type === "import_statement") return entries(named(node), null);

	const moduleNode = node.childForFieldName("module_name");
	const relative = moduleNode?.type === "relative_import";
	const level = relative ? (named(moduleNode).find((child) => child.type === "import_prefix")?.text.length ?? 0) : 0;
	const module = relative
		? (named(moduleNode).find((child) => child.type === "dotted_name")?.text ?? "")
		: (moduleNode?.text ?? "");
	const imported = named(node).filter((child) => child.id !== moduleNode?.id);
	return entries(imported, { module, level });
}

function chainOf(node: Node): string[] | null {
	switch (node.type) {
		case "identifier":
			return [node.text];
		case "attribute": {
			const object = node.childForFieldName("object");
			const attribute = node.childForFieldName("attribute");
			const inner = object ? chainOf(object) : null;
			return inner && attribute ? [...inner, attribute.text] : null;
		}
		case "call": {
			const callee = node.childForFieldName("function");
			const inner = callee ? chainOf(callee) : null;
			return inner ? [...inner, "()"] : null;
		}
		default:
			return null;
	}
}

/** Every call in a body, nested functions included. A call whose result is used by the next call is read as part of that call's chain, not alone. */
function callsIn(node: Node, calls: PyCall[]) {
	for (const child of named(node)) {
		const continued =
			child.type === "call" &&
			child.parent?.type === "attribute" &&
			child.parent.childForFieldName("object")?.id === child.id;
		const callee = child.type === "call" && !continued ? child.childForFieldName("function") : null;
		const chain = callee ? chainOf(callee) : null;
		if (chain) calls.push({ chain, line: lineOf(child) });
		callsIn(child, calls);
	}
}

function paramsOf(node: Node): PyParam[] {
	return named(node.childForFieldName("parameters")).flatMap((parameter): PyParam[] => {
		if (parameter.type === "identifier") return [{ name: parameter.text, type: null }];
		if (!["typed_parameter", "default_parameter", "typed_default_parameter"].includes(parameter.type)) return [];
		const name = parameter.childForFieldName("name") ?? named(parameter).find((child) => child.type === "identifier");
		const annotation = parameter.childForFieldName("type");
		const written = annotation ? named(annotation)[0] : undefined;
		return name ? [{ name: name.text, type: written ? dottedOf(written) : null }] : [];
	});
}

const identifiersOf = (node: Node | null): string[] =>
	!node
		? []
		: node.type === "identifier"
			? [node.text]
			: ["pattern_list", "tuple_pattern", "list_pattern"].includes(node.type)
				? named(node).flatMap((child) => identifiersOf(child))
				: [];

function localsIn(node: Node, locals: PyLocal[]) {
	for (const child of named(node)) {
		if (child.type === "assignment") {
			const left = child.childForFieldName("left");
			const right = child.childForFieldName("right");
			const callee = right?.type === "call" ? right.childForFieldName("function") : null;
			const chain = callee ? chainOf(callee) : null;
			const unpacked = left?.type !== "identifier";
			identifiersOf(left).forEach((name, index) =>
				locals.push({ name, chain: index === 0 ? chain : null, unpacked, line: lineOf(child) }),
			);
		} else if (child.type === "for_statement")
			for (const name of identifiersOf(child.childForFieldName("left")))
				locals.push({ name, chain: null, unpacked: false, line: lineOf(child) });
		else if (child.type === "as_pattern")
			for (const name of identifiersOf(child.childForFieldName("alias") ?? named(child).at(-1) ?? null))
				locals.push({ name, chain: null, unpacked: false, line: lineOf(child) });
		localsIn(child, locals);
	}
}

function functionOf(node: Node, decorators: PyDecorator[]): PyFunction | null {
	const name = node.childForFieldName("name");
	if (!name) return null;
	const calls: PyCall[] = [];
	const locals: PyLocal[] = [];
	const body = node.childForFieldName("body");
	if (body) {
		callsIn(body, calls);
		localsIn(body, locals);
	}
	return { name: name.text, line: lineOf(name), decorators, calls, params: paramsOf(node), locals };
}

function decoratorOf(node: Node): PyDecorator | null {
	const [expression] = named(node);
	if (!expression) return null;
	const parsed = exprOf(expression);
	if (parsed.kind === "name") return { name: parsed.name, args: [], kwargs: {}, line: lineOf(node) };
	if (parsed.kind === "call" && parsed.callee.kind === "name")
		return { name: parsed.callee.name, args: parsed.args, kwargs: parsed.kwargs, line: lineOf(node) };
	return null;
}

/** A `def` or `class` with the decorators written above it, however the grammar wraps them. */
function unwrap(node: Node): { definition: Node; decorators: PyDecorator[] } | null {
	if (node.type !== "decorated_definition")
		return node.type === "function_definition" || node.type === "class_definition"
			? { definition: node, decorators: [] }
			: null;
	const definition = node.childForFieldName("definition");
	if (!definition) return null;
	const decorators = named(node)
		.filter((child) => child.type === "decorator")
		.flatMap((child) => decoratorOf(child) ?? []);
	return { definition, decorators };
}

function classOf(node: Node): PyClass | null {
	const name = node.childForFieldName("name");
	if (!name) return null;
	const bases = named(node.childForFieldName("superclasses"))
		.filter((base) => base.type !== "keyword_argument")
		.flatMap((base) => dottedOf(base) ?? []);
	const attributes: Record<string, PyExpr> = {};
	const meta: Record<string, PyExpr> = {};
	const methods: PyFunction[] = [];
	for (const statement of named(node.childForFieldName("body"))) {
		const assignment = statement.type === "expression_statement" ? named(statement)[0] : null;
		if (assignment?.type === "assignment") {
			const left = assignment.childForFieldName("left");
			const right = assignment.childForFieldName("right");
			if (left?.type === "identifier" && right) attributes[left.text] = exprOf(right);
			continue;
		}
		const wrapped = unwrap(statement);
		if (
			wrapped?.definition.type === "class_definition" &&
			wrapped.definition.childForFieldName("name")?.text === "Meta"
		) {
			Object.assign(meta, classOf(wrapped.definition)?.attributes);
			continue;
		}
		if (wrapped?.definition.type !== "function_definition") continue;
		const method = functionOf(wrapped.definition, wrapped.decorators);
		if (method) methods.push(method);
	}
	return { name: name.text, line: lineOf(name), bases, attributes, meta, methods };
}

const NESTED = new Set(["if_statement", "elif_clause", "else_clause", "try_statement", "block"]);

function collectDefinition(wrapped: { definition: Node; decorators: PyDecorator[] }, facts: PyFileFacts) {
	if (wrapped.definition.type === "class_definition") {
		const found = classOf(wrapped.definition);
		if (found) facts.classes.push(found);
		return;
	}
	const found = functionOf(wrapped.definition, wrapped.decorators);
	if (found) facts.functions.push(found);
}

function collectExpression(statement: Node, facts: PyFileFacts) {
	if (statement.type === "call") {
		const call = exprOf(statement);
		if (call.kind === "call") facts.statements.push(call);
		return;
	}
	if (statement.type !== "assignment" && statement.type !== "augmented_assignment") return;
	const left = statement.childForFieldName("left");
	const right = statement.childForFieldName("right");
	if (left?.type === "identifier" && right)
		facts.assignments.push({
			name: left.text,
			value: exprOf(right),
			line: lineOf(statement),
			adds: statement.type === "augmented_assignment",
		});
}

/** Statements at module level, looking inside `if` and `try` blocks but never into a def or class. */
function collect(node: Node, facts: PyFileFacts) {
	for (const child of named(node)) {
		const wrapped = unwrap(child);
		if (NESTED.has(child.type)) collect(child, facts);
		else if (child.type === "import_statement" || child.type === "import_from_statement")
			facts.imports.push(...importsOf(child));
		else if (wrapped) collectDefinition(wrapped, facts);
		else if (child.type === "expression_statement") {
			const [statement] = named(child);
			if (statement) collectExpression(statement, facts);
		}
	}
}

/** Imports, classes, functions and the module-level URL configuration of one Python file. */
export function pythonFactsOf(parser: Parser, text: string): PyFileFacts {
	const facts: PyFileFacts = { imports: [], classes: [], functions: [], assignments: [], statements: [] };
	const tree = parser.parse(text);
	if (!tree) return facts;
	try {
		collect(tree.rootNode, facts);
	} finally {
		tree.delete();
	}
	return facts;
}
