import type * as TS from "typescript";

export type TsApi = typeof TS;

export interface ImportBinding {
	specifier: string;
	/** `default`, a named export, or `*` for a namespace import. */
	imported: string;
}

export interface JsxUse {
	tag: string;
	line: number;
}

export interface Declaration {
	name: string;
	line: number;
	isComponent: boolean;
	/** For `lazy(() => import("./X"))`: the module and export this declaration stands for. */
	lazy?: ImportBinding;
	/** The initializer as written, before `memo(...)`-style wrappers are peeled off `node`. */
	initializer?: TS.Expression;
	jsx: JsxUse[];
	node: TS.Node;
}

export type ExportRef = { from: null; local: string } | { from: string; local: string };

export interface FileFacts {
	path: string;
	source: TS.SourceFile;
	imports: Map<string, ImportBinding>;
	declarations: Map<string, Declaration>;
	/** Exported name → what it points at. `default` is the default export. */
	exports: Map<string, ExportRef>;
	/** Specifiers of `export * from`. */
	stars: string[];
}

const SCRIPT_KINDS: Record<string, (ts: TsApi) => TS.ScriptKind> = {
	".tsx": (ts) => ts.ScriptKind.TSX,
	".jsx": (ts) => ts.ScriptKind.JSX,
	".js": (ts) => ts.ScriptKind.JSX,
	".mjs": (ts) => ts.ScriptKind.JSX,
	".cjs": (ts) => ts.ScriptKind.JSX,
};

const extensionOf = (file: string) => /\.[^./]+$/.exec(file)?.[0] ?? "";

export const isParseable = (file: string) => /\.(?:[cm]?[jt]sx?)$/.test(file) && !file.endsWith(".d.ts");

const startsUppercase = (name: string) => /^[A-Z]/.test(name);

export const lineOf = (source: TS.SourceFile, node: TS.Node) =>
	source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

function jsxUses(ts: TsApi, source: TS.SourceFile, root: TS.Node): JsxUse[] {
	const uses: JsxUse[] = [];
	const visit = (node: TS.Node) => {
		if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName))
			uses.push({ tag: node.tagName.text, line: lineOf(source, node) });
		else if (ts.isJsxFragment(node)) uses.push({ tag: "", line: lineOf(source, node) });
		ts.forEachChild(node, visit);
	};
	visit(root);
	return uses;
}

/** `memo(Card)` and `forwardRef(function Card() {})` are the component they wrap. */
function unwrap(ts: TsApi, expression: TS.Expression): TS.Expression {
	let current = expression;
	while (ts.isCallExpression(current) && current.arguments.length > 0) {
		const [first] = current.arguments;
		if (ts.isIdentifier(first) || ts.isArrowFunction(first) || ts.isFunctionExpression(first)) return first;
		current = first;
	}
	return current;
}

const isDynamicImport = (ts: TsApi, node: TS.Node): node is TS.CallExpression & { arguments: [TS.StringLiteral] } =>
	ts.isCallExpression(node) &&
	node.expression.kind === ts.SyntaxKind.ImportKeyword &&
	node.arguments.length === 1 &&
	ts.isStringLiteralLike(node.arguments[0]);

/** The `then` callback's first parameter in `import("x").then((m) => ...)`, so `m.Name` can be read as the export. */
function thenParameter(ts: TsApi, node: TS.Node) {
	if (
		!ts.isCallExpression(node) ||
		!ts.isPropertyAccessExpression(node.expression) ||
		node.expression.name.text !== "then"
	)
		return undefined;
	const callback = node.arguments[0];
	const first = callback && ts.isFunctionLike(callback) ? callback.parameters[0] : undefined;
	return first && ts.isIdentifier(first.name) ? first.name.text : undefined;
}

/** The export read from the loaded module: `(await import("x")).Name` or `import("x").then((m) => ({ default: m.Name }))`. */
function importedName(ts: TsApi, loader: TS.Node, call: TS.CallExpression) {
	let name = "default";
	let module: string | undefined;
	const visit = (node: TS.Node) => {
		module = thenParameter(ts, node) ?? module;
		if (ts.isPropertyAccessExpression(node)) {
			const owner = ts.isParenthesizedExpression(node.expression) ? node.expression.expression : node.expression;
			const isLoaded = ts.isAwaitExpression(owner)
				? owner.expression === call
				: ts.isIdentifier(owner) && owner.text === module;
			if (isLoaded) name = node.name.text;
		}
		ts.forEachChild(node, visit);
	};
	visit(loader);
	return name;
}

/** `lazy(...)` around a dynamic import with a literal path: the one place a component's module is named in code. */
function lazyImportOf(ts: TsApi, initializer: TS.Expression): ImportBinding | undefined {
	if (!ts.isCallExpression(initializer)) return undefined;
	const callee = initializer.expression;
	const isLazy =
		(ts.isIdentifier(callee) && callee.text === "lazy") ||
		(ts.isPropertyAccessExpression(callee) && callee.name.text === "lazy");
	const loader = initializer.arguments[0];
	if (!isLazy || !loader || !(ts.isArrowFunction(loader) || ts.isFunctionExpression(loader))) return undefined;

	let found: TS.CallExpression | undefined;
	const visit = (node: TS.Node) => {
		if (!found && isDynamicImport(ts, node)) found = node;
		ts.forEachChild(node, visit);
	};
	visit(loader);
	const specifier = found && ts.isStringLiteralLike(found.arguments[0]) ? found.arguments[0].text : undefined;
	return found && specifier ? { specifier, imported: importedName(ts, loader, found) } : undefined;
}

function declarationOf(ts: TsApi, source: TS.SourceFile, name: string, body: TS.Node, at: TS.Node): Declaration {
	const jsx = jsxUses(ts, source, body);
	return { name, line: lineOf(source, at), isComponent: startsUppercase(name) && jsx.length > 0, jsx, node: body };
}

const hasModifier = (ts: TsApi, node: TS.Node, kind: TS.SyntaxKind) =>
	ts.canHaveModifiers(node) && Boolean(ts.getModifiers(node)?.some((modifier) => modifier.kind === kind));

function addImports(ts: TsApi, statement: TS.ImportDeclaration, facts: FileFacts) {
	if (!ts.isStringLiteral(statement.moduleSpecifier)) return;
	const specifier = statement.moduleSpecifier.text;
	const clause = statement.importClause;
	if (!clause) return;
	if (clause.name) facts.imports.set(clause.name.text, { specifier, imported: "default" });
	const named = clause.namedBindings;
	if (named && ts.isNamespaceImport(named)) facts.imports.set(named.name.text, { specifier, imported: "*" });
	else if (named)
		for (const element of named.elements)
			facts.imports.set(element.name.text, { specifier, imported: (element.propertyName ?? element.name).text });
}

function addExportDeclaration(ts: TsApi, statement: TS.ExportDeclaration, facts: FileFacts) {
	const from =
		statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) ? statement.moduleSpecifier.text : null;
	const clause = statement.exportClause;
	if (!clause) {
		if (from) facts.stars.push(from);
		return;
	}
	if (!ts.isNamedExports(clause)) return;
	for (const element of clause.elements)
		facts.exports.set(element.name.text, { from, local: (element.propertyName ?? element.name).text });
}

function addExportAssignment(ts: TsApi, statement: TS.ExportAssignment, facts: FileFacts) {
	const target = unwrap(ts, statement.expression);
	if (ts.isIdentifier(target)) facts.exports.set("default", { from: null, local: target.text });
	else if (ts.isArrowFunction(target) || ts.isFunctionExpression(target) || ts.isClassExpression(target)) {
		facts.declarations.set("default", declarationOf(ts, facts.source, "Default", target, statement));
		facts.exports.set("default", { from: null, local: "default" });
	}
}

function addDeclaration(ts: TsApi, statement: TS.Statement, facts: FileFacts) {
	const exported = hasModifier(ts, statement, ts.SyntaxKind.ExportKeyword);
	const isDefault = hasModifier(ts, statement, ts.SyntaxKind.DefaultKeyword);
	const add = (name: string, body: TS.Node, at: TS.Node, extra: Pick<Declaration, "lazy" | "initializer"> = {}) => {
		facts.declarations.set(name, { ...declarationOf(ts, facts.source, name, body, at), ...extra });
		if (isDefault) facts.exports.set("default", { from: null, local: name });
		else if (exported) facts.exports.set(name, { from: null, local: name });
	};

	if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && (statement.name || isDefault))
		add(statement.name?.text ?? "default", statement, statement);
	else if (ts.isVariableStatement(statement))
		for (const declaration of statement.declarationList.declarations) {
			if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
			add(declaration.name.text, unwrap(ts, declaration.initializer), declaration, {
				lazy: lazyImportOf(ts, declaration.initializer),
				initializer: declaration.initializer,
			});
		}
}

/** Imports, top-level declarations, exports and the JSX each declaration uses: all that the edges are built from. */
export function factsOf(ts: TsApi, path: string, text: string): FileFacts {
	const kind = (SCRIPT_KINDS[extensionOf(path)] ?? ((api) => api.ScriptKind.TS))(ts);
	const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, kind);
	const facts: FileFacts = { path, source, imports: new Map(), declarations: new Map(), exports: new Map(), stars: [] };

	for (const statement of source.statements) {
		if (ts.isImportDeclaration(statement)) addImports(ts, statement, facts);
		else if (ts.isExportDeclaration(statement)) addExportDeclaration(ts, statement, facts);
		else if (ts.isExportAssignment(statement)) addExportAssignment(ts, statement, facts);
		else addDeclaration(ts, statement, facts);
	}
	return facts;
}
