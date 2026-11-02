import type { Parser } from "@vscode/tree-sitter-wasm";

import type { FactsCache } from "./facts-cache";
import { pythonFactsOf, type PyClass, type PyFileFacts, type PyFunction, type PyImport } from "./python-syntax";

export interface PyModule {
	/** Dotted, from the project's own folder: `accounts.views`. */
	name: string;
	path: string;
	isPackage: boolean;
	facts: PyFileFacts;
}

export interface PyWorld {
	modules: Map<string, PyModule>;
}

/** What a dotted name in a file stands for, followed through imports and re-exports. */
export type PyRef =
	| { kind: "class"; module: PyModule; cls: PyClass; rest: string[] }
	| { kind: "function"; module: PyModule; fn: PyFunction; rest: string[] }
	| { kind: "module"; module: PyModule }
	/** Not project code: an installed package, or a name the project doesn't define. `from` is the module it came from, when known. */
	| { kind: "external"; name: string; from: string | null };

const MAX_HOPS = 6;

/** `accounts/views.py` is `accounts.views`; `accounts/__init__.py` is the package `accounts`. */
function moduleOf(path: string, dir: string) {
	const rel = dir === "." ? path : path.slice(dir.length + 1);
	const bare = rel.replace(/\.py$/, "");
	const isPackage = bare === "__init__" || bare.endsWith("/__init__");
	const name = (isPackage ? bare.replace(/\/?__init__$/, "") : bare).replaceAll("/", ".");
	return { name, isPackage };
}

/** Parses each Python file once and indexes it by module name. A file that won't parse is counted, not guessed at. */
export function buildWorld(parser: Parser, sources: { path: string; text: string }[], dir: string, cache?: FactsCache) {
	const modules = new Map<string, PyModule>();
	let unreadable = 0;
	for (const source of sources) {
		if (!source.path.endsWith(".py")) continue;
		try {
			const { name, isPackage } = moduleOf(source.path, dir);
			if (name) {
				const parse = () => pythonFactsOf(parser, source.text);
				const facts = cache ? cache.facts("py", source.path, source.text, parse) : parse();
				modules.set(name, { name, path: source.path, isPackage, facts });
			}
		} catch {
			unreadable++;
		}
	}
	return { world: { modules } as PyWorld, unreadable };
}

/** The module an import names, with leading dots counted from the importing file's package. */
function absoluteModule(entry: PyImport, from: PyModule) {
	if (entry.level === 0) return entry.module;
	const parts = from.name.split(".");
	const base = (from.isPackage ? parts : parts.slice(0, -1)).slice(
		0,
		Math.max(0, parts.length - entry.level + (from.isPackage ? 1 : 0)),
	);
	return [...base, ...(entry.module ? [entry.module] : [])].join(".");
}

function resolve(world: PyWorld, module: PyModule, segments: string[], hops: number): PyRef {
	const [head, ...rest] = segments;
	if (!head) return { kind: "module", module };
	if (hops > MAX_HOPS) return { kind: "external", name: segments.join("."), from: null };

	const cls = module.facts.classes.find((candidate) => candidate.name === head);
	if (cls) return { kind: "class", module, cls, rest };
	const fn = module.facts.functions.find((candidate) => candidate.name === head);
	if (fn) return { kind: "function", module, fn, rest };

	const entry = module.facts.imports.find((candidate) => candidate.local === head);
	const submodule = world.modules.get(`${module.name}.${head}`);
	if (submodule && !entry) return resolve(world, submodule, rest, hops + 1);
	if (!entry) return { kind: "external", name: segments.join("."), from: null };
	const target = absoluteModule(entry, module);
	const named = entry.name === null ? [] : [entry.name];
	const viaSubmodule = entry.name === null ? undefined : world.modules.get(`${target}.${entry.name}`);
	if (viaSubmodule) return resolve(world, viaSubmodule, rest, hops + 1);
	const owner = world.modules.get(target);
	if (!owner) return { kind: "external", name: [...named, ...rest].join("."), from: target };
	return resolve(world, owner, [...named, ...rest], hops + 1);
}

/** Follows `views.SignUpView` or `SignUpView` from a file to the class, function or module it names. */
export const lookup = (world: PyWorld, from: PyModule, dotted: string) => resolve(world, from, dotted.split("."), 0);
