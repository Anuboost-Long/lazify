import path from "@/shared/lib/path";

import { addApiCalls } from "./api-calls";
import type { AtlasEdge, AtlasNode, AtlasProject } from "./atlas-graph";
import { fileRoute, preferredVariant, routersOf, type FileRouter } from "./file-routes";
import { addReactRouterScreens } from "./react-router-screens";
import {
	addEdge,
	addScreen,
	componentId,
	componentOfTag,
	createContext,
	locate,
	nodeIdOf,
	type AnalysisInput,
	type Context,
	type Located,
} from "./ts-context";
import type { Declaration, FileFacts, TsApi } from "./ts-facts";

export type { AnalysisInput } from "./ts-context";

export interface AnalysisOutput {
	nodes: AtlasNode[];
	edges: AtlasEdge[];
	warnings: string[];
	/** Calls into project code that couldn't be followed. */
	unfollowedCalls: number;
}

const HTTP_VERBS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
const ROUTER_LABELS: Record<FileRouter, string> = {
	"next-app": "Next.js app router",
	"next-pages": "Next.js pages router",
	"expo-router": "Expo Router",
};

const relativeToProject = (project: AtlasProject, file: string) =>
	project.dir === "." ? file : file.slice(project.dir.length + 1);
const inWorkspace = (project: AtlasProject, relative: string) =>
	project.dir === "." ? relative : `${project.dir}/${relative}`;

function addEndpoints(context: Context, route: string, file: string) {
	const { project } = context.input;
	const facts = context.facts.get(file);
	if (!facts) return;
	const verbs = HTTP_VERBS.filter((verb) => facts.exports.has(verb));
	for (const verb of verbs.length ? verbs : ["ANY"]) {
		const id = `endpoint:${project.id}:${verb}:${route}`;
		context.nodes.set(id, {
			id,
			kind: "http_endpoint",
			name: `${verb} ${route}`,
			path: file,
			parentId: `file:${file}`,
			startLine: facts.declarations.get(verb)?.line ?? 1,
			projectId: project.id,
			language: project.language,
			framework: project.framework,
			confidence: "verified",
		});
	}
}

/** Route files by router and route; several files (platform variants) can share one route. */
function collectFileRoutes(context: Context) {
	const { project, packageJson } = context.input;
	const relatives = [...context.facts.keys()].map((file) => relativeToProject(project, file));
	const screens = new Map<string, { router: FileRouter; route: string; files: string[] }>();

	for (const router of routersOf(relatives, packageJson))
		for (const relative of relatives) {
			const found = fileRoute(router, relative);
			if (found?.kind === "endpoint") addEndpoints(context, found.route, inWorkspace(project, relative));
			if (found?.kind !== "screen") continue;
			const key = `${router}:${found.route}`;
			const entry = screens.get(key) ?? { router, route: found.route, files: [] };
			screens.set(key, { ...entry, files: [...entry.files, relative] });
		}
	return [...screens.values()];
}

/** The route file's default export is the screen itself, so its component is not listed again. */
function addFileRouteScreen(context: Context, screen: { route: string; located: Located; summary: string }) {
	const { facts, declaration } = screen.located;
	const id = addScreen(context, {
		route: screen.route,
		file: facts.path,
		line: declaration.line,
		summary: screen.summary,
	});
	if (id) context.screenOf.set(componentId(facts.path, declaration.name), id);
}

function addFileRouteScreens(context: Context) {
	const { project } = context.input;
	for (const { router, route, files } of collectFileRoutes(context)) {
		const file = inWorkspace(project, preferredVariant(files));
		const located = locate(context, file, "default");
		if (located) addFileRouteScreen(context, { route, located, summary: `${ROUTER_LABELS[router]}: ${file}` });
		else
			context.warnings.push(
				`${file} is a ${ROUTER_LABELS[router]} screen with no default export the analyzer can read.`,
			);
	}
}

function addComponentNodes(context: Context) {
	const { project } = context.input;
	for (const facts of context.facts.values())
		for (const declaration of facts.declarations.values()) {
			const id = componentId(facts.path, declaration.name);
			if (!declaration.isComponent || context.screenOf.has(id)) continue;
			context.nodes.set(id, {
				id,
				kind: "component",
				name: declaration.name === "default" ? path.basename(facts.path).replace(/\.[^.]+$/, "") : declaration.name,
				path: facts.path,
				parentId: `file:${facts.path}`,
				startLine: declaration.line,
				projectId: project.id,
				language: project.language,
				framework: project.framework,
				confidence: "verified",
			});
		}
}

function addRendersFrom(context: Context, facts: FileFacts, declaration: Declaration) {
	const from = nodeIdOf(context, { facts, declaration });
	for (const use of declaration.jsx) {
		const target = use.tag ? componentOfTag(context, facts, use.tag) : null;
		const to = target && nodeIdOf(context, target);
		if (to && to !== from)
			addEdge(context, { from, to, kind: "renders", evidence: { path: facts.path, line: use.line } });
	}
}

function addRenderEdges(context: Context) {
	for (const facts of context.facts.values())
		for (const declaration of facts.declarations.values()) {
			const isScreenRoot = context.screenOf.has(componentId(facts.path, declaration.name));
			if (declaration.isComponent || isScreenRoot) addRendersFrom(context, facts, declaration);
		}
}

/**
 * Screens, components and what renders what in one TypeScript or JavaScript
 * project. Syntax only: a tag counts as a component only when it resolves to a
 * declaration in the project, so nothing here is guessed.
 */
export function analyzeTypeScript(ts: TsApi, input: AnalysisInput): AnalysisOutput {
	const context = createContext(ts, input);
	addFileRouteScreens(context);
	addReactRouterScreens(context);
	addComponentNodes(context);
	addRenderEdges(context);
	addApiCalls(context);
	return {
		nodes: [...context.nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
		edges: [...context.edges.values()].sort((a, b) => a.id.localeCompare(b.id)),
		warnings: context.warnings,
		unfollowedCalls: context.unfollowed,
	};
}
