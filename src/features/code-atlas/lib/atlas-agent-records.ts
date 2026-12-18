import type { AtlasEdge, AtlasGraph, AtlasNode } from "./atlas-graph";
import { createLensModel, type LensModel, type ScreenFoundation, type Trace } from "./lens-model";
import { projectKeyOf, readLinks } from "./project-links";

/** Results stay small enough for an agent's context: lists are capped, and say so. */
const LIST_LIMIT = 40;
const STEP_LIMIT = 60;

const where = (path: string, line: number | undefined) => (line ? `${path}:${line}` : path);

function capped<T>(items: T[], limit = LIST_LIMIT) {
	return items.length > limit ? { items: items.slice(0, limit), omitted: items.length - limit } : { items };
}

interface Records {
	nodes: Map<string, AtlasNode>;
	incoming: Map<string, AtlasEdge[]>;
	outgoing: Map<string, AtlasEdge[]>;
}

const recordCache = new WeakMap<AtlasGraph, Records>();
const lensCache = new WeakMap<AtlasGraph, { links: string; model: LensModel }>();

/** The analyzer's nodes and edges of every kind, indexed once per scan. */
export function recordsOf(graph: AtlasGraph): Records {
	const known = recordCache.get(graph);
	if (known) return known;
	const nodes = new Map((graph.records?.nodes ?? []).map((node) => [node.id, node]));
	const incoming = new Map<string, AtlasEdge[]>();
	const outgoing = new Map<string, AtlasEdge[]>();
	for (const edge of graph.records?.edges ?? []) {
		outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge]);
		incoming.set(edge.to, [...(incoming.get(edge.to) ?? []), edge]);
	}
	const built = { nodes, incoming, outgoing };
	recordCache.set(graph, built);
	return built;
}

/** The same lens model the screens show, with the links the user confirmed, so an agent and the user read one answer. */
export function lensOf(graph: AtlasGraph) {
	const links = readLinks(projectKeyOf(graph));
	const key = JSON.stringify(links);
	const known = lensCache.get(graph);
	if (known?.links === key) return known.model;
	const model = createLensModel(graph, links);
	lensCache.set(graph, { links: key, model });
	return model;
}

export const briefRecord = (node: AtlasNode) => ({
	id: node.id,
	kind: node.kind,
	name: node.name,
	at: where(node.path, node.startLine),
	project: node.projectId,
});

const edgeSummary = (edge: AtlasEdge, other: AtlasNode | undefined) => ({
	kind: edge.kind,
	other: other ? briefRecord(other) : null,
	confidence: edge.confidence,
	evidence: edge.evidence ? where(edge.evidence.path, edge.evidence.line) : null,
	note: edge.note,
});

/** Any record by id with what it leads to and what leads to it, each with the line that says so. */
export function inspectRecord(graph: AtlasGraph, id: string) {
	const records = recordsOf(graph);
	const node = records.nodes.get(id);
	if (!node) return null;
	return {
		...briefRecord(node),
		summary: node.summary,
		request: node.request,
		endpoint: node.endpoint,
		confidence: node.confidence,
		leadsTo: capped((records.outgoing.get(id) ?? []).map((edge) => edgeSummary(edge, records.nodes.get(edge.to)))),
		reachedFrom: capped(
			(records.incoming.get(id) ?? []).map((edge) => edgeSummary(edge, records.nodes.get(edge.from))),
		),
	};
}

export function findRecords(graph: AtlasGraph, needle: string) {
	const lower = needle.toLowerCase();
	return [...recordsOf(graph).nodes.values()].filter(
		(node) => node.name.toLowerCase().includes(lower) || node.path.toLowerCase().includes(lower),
	);
}

export function projectsSummary(graph: AtlasGraph) {
	const records = graph.records?.nodes ?? [];
	return (graph.projects ?? []).map((project) => {
		const own = records.filter((node) => node.projectId === project.id);
		const count = (kind: AtlasNode["kind"]) => own.filter((node) => node.kind === kind).length;
		return {
			id: project.id,
			name: project.name,
			folder: project.dir,
			kind: project.kind,
			language: project.language,
			framework: project.framework,
			analysis: project.analysis,
			unfollowedCalls: project.unfollowedCalls,
			missingEvidence: project.missingEvidence,
			screens: count("screen"),
			endpoints: count("http_endpoint"),
			apiCalls: count("api_client_call"),
			jobs: count("job"),
		};
	});
}

function projectScope(graph: AtlasGraph, name: unknown) {
	if (typeof name !== "string" || !name.trim()) return null;
	const found = (graph.projects ?? []).find(
		(project) => project.id === name || project.name.toLowerCase() === name.trim().toLowerCase(),
	);
	if (!found) throw new Error(`No project "${name}". atlas_projects lists them.`);
	return found.id;
}

const matches = (needle: string, ...fields: (string | undefined)[]) =>
	!needle || fields.some((field) => field?.toLowerCase().includes(needle));

export function listScreens(graph: AtlasGraph, args: Record<string, unknown>) {
	const needle = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
	const rows = lensOf(graph)
		.screens(projectScope(graph, args.project))
		.flatMap((group) => group.screens)
		.filter((screen) => matches(needle, screen.name, screen.at.path))
		.map((screen) => ({
			id: screen.id,
			route: screen.name,
			at: where(screen.at.path, screen.at.line),
			apiCalls: screen.calls,
			confidence: screen.confidence,
		}));
	return capped(rows);
}

export function listEndpoints(graph: AtlasGraph, args: Record<string, unknown>) {
	const needle = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
	const model = lensOf(graph);
	const rows = model
		.apis(projectScope(graph, args.project))
		.endpointGroups.flatMap((group) => group.endpoints)
		.filter((endpoint) => matches(needle, endpoint.name, endpoint.handler, endpoint.at.path));
	return capped(
		rows.map((endpoint) => {
			const detail = model.api(endpoint.id);
			return {
				id: endpoint.id,
				route: endpoint.name,
				handler: endpoint.handler,
				auth: endpoint.auth ?? "none declared",
				at: where(endpoint.at.path, endpoint.at.line),
				confidence: endpoint.confidence,
				callers: detail?.kind === "endpoint" ? detail.callers.length : 0,
			};
		}),
	);
}

function traceLines(trace: Trace) {
	return {
		call: trace.call.name,
		steps: trace.steps.map((step) => ({
			via: step.via,
			kind: step.kind,
			name: step.node.name,
			at: where(step.at.path, step.at.line),
			confidence: step.node.confidence,
			note: step.note,
		})),
		end: trace.end.kind,
	};
}

function foundationSummary(foundation: ScreenFoundation) {
	return {
		screen: {
			id: foundation.screen.id,
			route: foundation.screen.name,
			at: where(foundation.screen.at.path, foundation.screen.at.line),
		},
		components: foundation.components.map((component) => ({
			name: component.name,
			at: where(component.at.path, component.at.line),
			renders: component.children.length,
		})),
		actions: foundation.actions.map((action) => ({
			name: action.name,
			owner: action.owner,
			at: where(action.at.path, action.at.line),
			apiCalls: action.calls,
		})),
		apiCalls: foundation.calls.map((call) => ({
			id: call.id,
			request: call.name,
			at: where(call.at.path, call.at.line),
			via: call.via,
		})),
		files: foundation.files,
	};
}

/** What a screen is made of and every request it makes, followed on into the server routes and their code. */
export function describeScreen(graph: AtlasGraph, id: string) {
	const model = lensOf(graph);
	const foundation = model.foundation(id);
	if (!foundation) return null;
	return { ...foundationSummary(foundation), journeys: capped(model.traces(id).map(traceLines), 12) };
}

/** What happens when an endpoint is called: who calls it, the handler, and what the handler goes on to call and touch. */
export function describeEndpoint(graph: AtlasGraph, id: string) {
	const detail = lensOf(graph).api(id);
	if (detail?.kind !== "endpoint") return null;
	const node = recordsOf(graph).nodes.get(id);
	return {
		route: detail.endpoint.name,
		at: where(detail.endpoint.at.path, detail.endpoint.at.line),
		confidence: detail.endpoint.confidence,
		auth: detail.endpoint.auth ?? "none declared",
		handler: detail.endpoint.handler,
		handlerAt: detail.handlerAt ? where(detail.handlerAt.path, detail.handlerAt.line) : null,
		summary: node?.summary,
		thenIt: capped(
			detail.chain.steps.map((step) => ({
				depth: step.depth,
				via: step.via,
				kind: step.node.kind,
				name: step.node.name,
				at: where(step.at.path, step.at.line),
				confidence: step.confidence,
				note: step.note,
			})),
			STEP_LIMIT,
		),
		chainTruncated: detail.chain.truncated,
		calledFrom: capped(
			detail.callers.map((caller) => ({
				project: caller.project,
				request: `${caller.request.method ?? "?"} ${caller.request.path}`,
				at: where(caller.at.path, caller.at.line),
				match: caller.confidence,
				basis: caller.basis,
			})),
		),
		scope:
			"Static analysis: calls are followed only where the code names what it calls. A match between a client call and a route is inferred unless the user confirmed the app talks to that server.",
	};
}
