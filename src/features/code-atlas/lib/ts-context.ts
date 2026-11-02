import type { AtlasEdge, AtlasNode, AtlasProject, Confidence } from "./atlas-graph";
import type { FactsCache } from "./facts-cache";
import { factsOf, isParseable, type Declaration, type FileFacts, type TsApi } from "./ts-facts";
import { projectResolver, type Resolver } from "./ts-resolve";

export interface AnalysisInput {
	project: AtlasProject;
	/** The project's own files, relative to the workspace. */
	sources: { path: string; text: string }[];
	packageJson: string;
	/** `tsconfig.json` and `jsconfig.json` texts by workspace-relative path. */
	configs: Map<string, string>;
	/** Parse results kept from the last scan; set by the worker, never sent to it. */
	cache?: FactsCache;
}

export interface Located {
	facts: FileFacts;
	declaration: Declaration;
}

export interface Context {
	ts: TsApi;
	input: AnalysisInput;
	facts: Map<string, FileFacts>;
	resolver: Resolver;
	nodes: Map<string, AtlasNode>;
	edges: Map<string, AtlasEdge>;
	warnings: string[];
	/** A component that is a screen's root → that screen's node id. */
	screenOf: Map<string, string>;
	/** Calls into project code that couldn't be followed (class instances, computed members). */
	unfollowed: number;
}

const MAX_HOPS = 6;

export const componentId = (file: string, name: string) => `comp:${file}#${name}`;

export function createContext(ts: TsApi, input: AnalysisInput): Context {
	const facts = new Map<string, FileFacts>();
	const warnings: string[] = [];
	let unreadable = 0;
	for (const source of input.sources) {
		if (!isParseable(source.path)) continue;
		try {
			const parse = () => factsOf(ts, source.path, source.text);
			facts.set(source.path, input.cache ? input.cache.facts("ts", source.path, source.text, parse) : parse());
		} catch {
			unreadable++;
		}
	}
	if (unreadable) warnings.push(`${unreadable} files in ${input.project.name} couldn't be parsed and are left out.`);
	return {
		ts,
		input,
		facts,
		resolver: projectResolver(ts, [...facts.keys()], input.configs, input.project.dir),
		nodes: new Map(),
		edges: new Map(),
		warnings,
		screenOf: new Map(),
		unfollowed: 0,
	};
}

/** The declaration an import binding or a local name stands for, one hop at a time. */
export function locateLocal(context: Context, facts: FileFacts, local: string, hops: number): Located | null {
	const declaration = facts.declarations.get(local);
	if (declaration?.lazy) {
		const loaded = context.resolver.resolve(facts.path, declaration.lazy.specifier);
		return loaded ? locate(context, loaded, declaration.lazy.imported, hops + 1) : null;
	}
	if (declaration) return { facts, declaration };
	const binding = facts.imports.get(local);
	if (!binding || binding.imported === "*") return null;
	const next = context.resolver.resolve(facts.path, binding.specifier);
	return next ? locate(context, next, binding.imported, hops + 1) : null;
}

/** Where `name` is exported from `file`, following re-exports and barrel files. */
export function locate(context: Context, file: string, name: string, hops = 0): Located | null {
	const facts = context.facts.get(file);
	if (!facts || hops > MAX_HOPS) return null;

	const ref = facts.exports.get(name);
	if (ref?.from) {
		const next = context.resolver.resolve(file, ref.from);
		return next ? locate(context, next, ref.local, hops + 1) : null;
	}
	if (ref) return locateLocal(context, facts, ref.local, hops);
	if (name === "default") return null;

	for (const star of facts.stars) {
		const next = context.resolver.resolve(file, star);
		const found = next && locate(context, next, name, hops + 1);
		if (found) return found;
	}
	return null;
}

/** The component a JSX tag in `facts` stands for, when it is one of the project's own. */
export function componentOfTag(context: Context, facts: FileFacts, tag: string): Located | null {
	const found = locateLocal(context, facts, tag, 0);
	return found?.declaration.isComponent ? found : null;
}

/** The id a component goes by in edges: its screen's, when it is a screen's root. */
export function nodeIdOf(context: Context, located: Located) {
	const id = componentId(located.facts.path, located.declaration.name);
	return context.screenOf.get(id) ?? id;
}

export function addEdge(context: Context, edge: Omit<AtlasEdge, "id" | "confidence">) {
	const id = `${edge.kind}:${edge.from}->${edge.to}`;
	if (!context.edges.has(id)) context.edges.set(id, { ...edge, id, confidence: "verified" });
}

export function addScreen(
	context: Context,
	screen: {
		route: string;
		/** The file and line the screen is anchored at. */
		file: string;
		line: number;
		summary: string;
		confidence?: Confidence;
		idSuffix?: string;
	},
) {
	const { project } = context.input;
	const id = `screen:${project.id}:${screen.route}${screen.idSuffix ?? ""}`;
	if (context.nodes.has(id)) return null;
	context.nodes.set(id, {
		id,
		kind: "screen",
		name: screen.route,
		path: screen.file,
		parentId: `file:${screen.file}`,
		startLine: screen.line,
		summary: screen.summary,
		projectId: project.id,
		language: project.language,
		framework: project.framework,
		confidence: screen.confidence ?? "verified",
	});
	return id;
}
