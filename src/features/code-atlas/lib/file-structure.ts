import type { AtlasIndex, AtlasNode } from "./atlas-graph";

export type StructureId =
	"imports" | "types" | "constants" | "state" | "hooks" | "functions" | "effects" | "components" | "exports";

export const STRUCTURE_IDS: StructureId[] = [
	"imports",
	"types",
	"constants",
	"state",
	"hooks",
	"functions",
	"effects",
	"components",
	"exports",
];

export interface StructureItem {
	name: string;
	/** 1-based line in the file. */
	line: number;
	/** What the item is, where that helps: "package" or "project" for an import, how often a hook is called. */
	detail?: string;
}

export interface FileStructure {
	/** `text` was read by patterns from the file itself; `graph` is what the project scan already knew. */
	source: "text" | "graph";
	categories: Record<StructureId, StructureItem[]>;
}

const emptyCategories = (): Record<StructureId, StructureItem[]> => ({
	imports: [],
	types: [],
	constants: [],
	state: [],
	hooks: [],
	functions: [],
	effects: [],
	components: [],
	exports: [],
});

/** Comments blanked out, line breaks kept, so a commented-out hook is never counted and line numbers hold. */
export function withoutComments(text: string) {
	return text
		.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
		.replace(/(^|[^:"'`\\])\/\/.*$/gm, (_, before: string) => before);
}

const BUILT_IN_HOOKS = new Set([
	"useState",
	"useReducer",
	"useEffect",
	"useLayoutEffect",
	"useInsertionEffect",
	"useRef",
	"useMemo",
	"useCallback",
	"useContext",
	"useId",
	"useTransition",
	"useDeferredValue",
	"useImperativeHandle",
	"useSyncExternalStore",
	"useDebugValue",
]);

const IMPORT_FROM = /\bfrom\s+["']([^"'\n]+)["']/;
const IMPORT_SIDE_EFFECT = /^\s*import\s+["']([^"'\n]+)["']/;
const TYPE_DECLARATION = /^\s*(?:export\s+)?(?:declare\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/;
const CONSTANT = /^\s*(?:export\s+)?const\s+([A-Z][A-Z0-9_]+)\s*[:=]/;
const STATE = /\bconst\s*\[\s*([\w$]+)\s*,\s*[\w$]+\s*\]\s*=\s*(?:React\.)?use(?:State|Reducer)\b/;
const EFFECT = /\b(?:React\.)?use(?:Layout|Insertion)?Effect\s*\(/;
const HOOK_CALL = /\b(use[A-Z][\w$]*)\s*\(/g;
const FUNCTION_DECLARATION = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*[(<]/;
const ARROW_FUNCTION =
	/^\s{0,2}(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(?:async\s*)?(?:\([^)\n]*\)|[\w$]+)\s*(?::[^=\n>]+)?=>/;
const CLASS_COMPONENT =
	/^\s*(?:export\s+)?(?:default\s+)?class\s+([A-Z][\w$]*)\s+extends\s+(?:React\.)?(?:Pure)?Component\b/;
const EXPORT_DECLARATION =
	/^\s*export\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?(?:function\s*\*?|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/;
const EXPORT_DEFAULT_NAME = /^\s*export\s+default\s+([A-Za-z_$][\w$]*)\s*;?\s*$/;
const EXPORT_LIST = /^\s*export\s*\{([^}]*)\}/;

const hasJsx = (path: string) => /\.(tsx|jsx|vue|svelte)$/i.test(path);
const isPascal = (name: string) => /^[A-Z]/.test(name);

/** What a file holds, read from its text by patterns (not a parse), so a count can be off on unusual code. */
export function structureFromText(path: string, text: string): FileStructure {
	const categories = emptyCategories();
	const lines = withoutComments(text).split("\n");
	const hookCalls = new Map<string, StructureItem>();
	const definedHere = new Set<string>();

	lines.forEach((content, at) => {
		const line = at + 1;
		const match = (pattern: RegExp) => pattern.exec(content);

		const imported = match(IMPORT_FROM) ?? match(IMPORT_SIDE_EFFECT);
		if (imported && /^\s*(import|export)\b|^\s*[\w$,{}\s*]+\bfrom\b/.test(content)) {
			const local = /^(\.|[@~#]\/)/.test(imported[1]);
			categories.imports.push({ name: imported[1], line, detail: local ? "project" : "package" });
		}

		const type = match(TYPE_DECLARATION);
		if (type) categories.types.push({ name: type[1], line });

		const constant = match(CONSTANT);
		if (constant) categories.constants.push({ name: constant[1], line });

		const state = match(STATE);
		if (state) categories.state.push({ name: state[1], line });

		if (EFFECT.test(content)) categories.effects.push({ name: "useEffect", line });

		const functionName = match(FUNCTION_DECLARATION)?.[1] ?? match(ARROW_FUNCTION)?.[1];
		const classComponent = match(CLASS_COMPONENT)?.[1];
		if (classComponent) categories.components.push({ name: classComponent, line });
		else if (functionName) {
			definedHere.add(functionName);
			const item = { name: functionName, line };
			if (hasJsx(path) && isPascal(functionName)) categories.components.push(item);
			else categories.functions.push(item);
		}

		const exported = match(EXPORT_DECLARATION)?.[1] ?? match(EXPORT_DEFAULT_NAME)?.[1];
		if (exported) categories.exports.push({ name: exported, line });
		const list = match(EXPORT_LIST);
		if (list) {
			for (const part of list[1].split(",")) {
				const name = part
					.trim()
					.split(/\s+as\s+/)
					.pop()
					?.trim();
				if (name) categories.exports.push({ name, line });
			}
		}

		for (const call of content.matchAll(HOOK_CALL)) {
			const name = call[1];
			if (BUILT_IN_HOOKS.has(name)) continue;
			const seen = hookCalls.get(name);
			if (seen) seen.detail = String(Number(seen.detail ?? 1) + 1);
			else hookCalls.set(name, { name, line, detail: "1" });
		}
	});

	// A hook the file defines is a function here, not one it uses.
	categories.hooks = [...hookCalls.values()].filter((hook) => !definedHere.has(hook.name));
	return { source: "text", categories };
}

/** What the project scan already knows of a file, for when its text isn't available (the sample city, an unreadable file). */
export function structureFromGraph(index: AtlasIndex, file: AtlasNode): FileStructure {
	const categories = emptyCategories();
	const { outgoing } = index.edgesOf(file.id);
	for (const edge of outgoing) {
		if (edge.kind !== "imports") continue;
		const target = index.node(edge.to);
		categories.imports.push({ name: target?.path ?? edge.to, line: edge.evidence?.line ?? 0, detail: "project" });
	}
	for (const symbol of index.children(file.id)) {
		const item = { name: symbol.name, line: symbol.startLine ?? 0 };
		if (symbol.kind === "type") categories.types.push(item);
		else if (symbol.kind === "class") categories.components.push(item);
		else categories.functions.push(item);
		categories.exports.push(item);
	}
	return { source: "graph", categories };
}

export function structureOf(index: AtlasIndex, file: AtlasNode, text: string | null): FileStructure {
	return text === null ? structureFromGraph(index, file) : structureFromText(file.path, text);
}

/** The categories a file actually has, in the order the blueprint lists them. */
export const presentCategories = (structure: FileStructure) =>
	STRUCTURE_IDS.filter((id) => structure.categories[id].length > 0);

/** A short file has little to blueprint: its code is the better view. */
export const isSmallFile = (lines: number, structure: FileStructure) =>
	lines > 0 && (lines <= 25 || STRUCTURE_IDS.reduce((total, id) => total + structure.categories[id].length, 0) <= 2);
