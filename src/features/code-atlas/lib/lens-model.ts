import type { AtlasGraph, AtlasNode, Confidence, EdgeKind, EndpointInfo, HttpRequestInfo } from "./atlas-graph";
import { createChainIndex, type ChainStep, type EndpointChain } from "./endpoint-chain";
import { matchCalls, type MatchBasis, type ProjectLink, type Unmatched } from "./match-calls";
import { indexRecords, type RecordsIndex, type Step } from "./records-index";

export type LensId = "screens" | "apis" | "journeys" | "files";

/** Why a lens has nothing to show; the page turns it into words. */
export type LensGap = "noRecords" | "noScreens" | "noApis" | "noJourneys";

export interface LensAvailability {
	id: LensId;
	count: number;
	gap?: LensGap;
}

export interface SourceRef {
	path: string;
	line: number;
}

export interface ItemRef {
	id: string;
	name: string;
	at: SourceRef;
	confidence: Confidence;
	projectId?: string;
}

export interface ScreenRow extends ItemRef {
	/** API calls this screen reaches. */
	calls: number;
	summary?: string;
}

export interface ScreenGroup {
	key: string;
	/** `/inf`, or `/` for the root; null for screens whose path couldn't be read. */
	segment: string | null;
	/** Set when the catalog spans several apps. */
	project: string | null;
	screens: ScreenRow[];
}

export interface ComponentNode extends ItemRef {
	renderedAt: SourceRef | null;
	children: ComponentNode[];
}

export interface ActionRow {
	id: string;
	name: string;
	/** The component whose JSX hands this over to an event. */
	owner: string;
	at: SourceRef;
	target: SourceRef;
	calls: number;
}

export interface CallRow extends ItemRef {
	request: HttpRequestInfo;
	/** Names between the screen and the call, nearest the screen first. */
	via: string[];
}

export interface ScreenFoundation {
	screen: ScreenRow;
	components: ComponentNode[];
	truncated: boolean;
	actions: ActionRow[];
	calls: CallRow[];
	files: string[];
}

export interface TraceStep {
	node: ItemRef;
	kind: AtlasNode["kind"];
	/** How the previous step leads here; null for the screen. */
	via: EdgeKind | null;
	at: SourceRef;
	/** How a match to a server route was made, and what it leaves unproven. */
	note?: string;
	/** Indent, for the steps that continue into the server's code. */
	depth?: number;
}

/** Where a trace stops, and why it can't go further. */
export type TraceEnd =
	| { kind: "pathUnknown" }
	| { kind: "noServer" }
	| { kind: "noRoute" }
	| { kind: "ambiguous" }
	/** The trace reached a route; the steps carry on into its code. */
	| { kind: "served"; truncated: boolean };

export interface ProjectRef {
	id: string;
	name: string;
}

/** The server route a client call reaches, and how sure that is. */
export interface ServerMatch {
	endpoint: EndpointRow;
	handlerAt: SourceRef | null;
	confidence: Confidence;
	basis: MatchBasis;
	note: string;
	client: ProjectRef | null;
	server: ProjectRef | null;
	/** The user confirmed that the calling app talks to this server. */
	confirmed: boolean;
}

/** A client call that reaches an endpoint. */
export interface CallerRow extends ItemRef {
	request: HttpRequestInfo;
	basis: MatchBasis;
	project: string | null;
}

export interface Trace {
	call: CallRow;
	steps: TraceStep[];
	end: TraceEnd;
}

export interface ApiCallRow extends ItemRef {
	request: HttpRequestInfo;
	/** Screens that reach this call. */
	callers: number;
}

export interface ApiHostGroup {
	key: string;
	host: HttpRequestInfo["base"];
	calls: ApiCallRow[];
}

export interface EndpointRow extends ItemRef {
	handler: string;
	auth: EndpointInfo["auth"];
}

/** Endpoints under one first path segment, so hundreds stay browsable. */
export interface EndpointGroup {
	key: string;
	endpoints: EndpointRow[];
}

export interface ApiCatalog {
	endpointGroups: EndpointGroup[];
	jobs: ItemRef[];
	hosts: ApiHostGroup[];
}

export type ApiDetail =
	| {
			kind: "call";
			call: ApiCallRow;
			callers: ItemRef[];
			owner: ItemRef | null;
			server: ServerMatch | null;
			unmatched: Unmatched | null;
	  }
	| {
			kind: "endpoint";
			endpoint: EndpointRow;
			handlerAt: SourceRef | null;
			summary?: string;
			chain: EndpointChain;
			callers: CallerRow[];
	  }
	| { kind: "job"; job: ItemRef; summary?: string };

export interface LensModel {
	hasRecords: boolean;
	lenses: (scope: string | null) => LensAvailability[];
	defaultLens: () => LensId;
	screens: (scope: string | null) => ScreenGroup[];
	journeys: (scope: string | null) => ScreenRow[];
	foundation: (screenId: string) => ScreenFoundation | null;
	traces: (screenId: string) => Trace[];
	/** Everything a screen leads to as one tree: its components, their calls, the server routes they reach and what those run. */
	uiFlow: (screenId: string) => EndpointChain | null;
	apis: (scope: string | null) => ApiCatalog;
	api: (id: string) => ApiDetail | null;
}

const COMPONENT_DEPTH = 3;
export const COMPONENT_LIMIT = 60;

const sourceOf = (node: AtlasNode): SourceRef => ({ path: node.path, line: node.startLine ?? 1 });

function refOf(node: AtlasNode): ItemRef {
	return {
		id: node.id,
		name: node.name,
		at: sourceOf(node),
		confidence: node.confidence ?? "verified",
		projectId: node.projectId,
	};
}

const inScope = (node: AtlasNode, scope: string | null) => scope === null || node.projectId === scope;

function segmentOf(node: AtlasNode) {
	if (node.confidence === "inferred" && node.name === "Unresolved path") return null;
	const first = node.name.split("/")[1];
	return first ? `/${first}` : "/";
}

/** The root first, unreadable paths last. */
function rankOf(group: ScreenGroup) {
	if (group.segment === "/") return 0;
	return group.segment === null ? 2 : 1;
}

function compareGroups(a: ScreenGroup, b: ScreenGroup) {
	const rank = rankOf;
	return (
		(a.project ?? "").localeCompare(b.project ?? "") ||
		rank(a) - rank(b) ||
		(a.segment ?? "").localeCompare(b.segment ?? "")
	);
}

/** A top-level route with nothing under it (`/about-us` in a flat app) joins the root group instead of being a group of one. */
function foldLoneScreens(groups: Map<string, ScreenGroup>) {
	for (const [key, group] of groups) {
		const isLone =
			group.segment !== null &&
			group.segment !== "/" &&
			group.screens.length === 1 &&
			group.screens[0].name === group.segment;
		if (!isLone) continue;
		const rootKey = `${group.project ?? ""}|/`;
		const root = groups.get(rootKey) ?? { key: rootKey, segment: "/", project: group.project, screens: [] };
		root.screens.push(...group.screens);
		groups.set(rootKey, root);
		groups.delete(key);
	}
}

/** The first path segment that names something: `/api/v1/Order/Create` groups under `Order`. */
function endpointGroupOf(name: string) {
	const path = name.slice(name.indexOf(" ") + 1);
	const segment = path.split("/").find((part) => part && part.toLowerCase() !== "api" && !/^v(\d|\{)/i.test(part));
	return segment ? `/${segment}` : "/";
}

const endpointRow = (node: AtlasNode): EndpointRow => ({
	...refOf(node),
	handler: node.endpoint?.handler ?? "",
	auth: node.endpoint?.auth ?? null,
});

function hostKey(base: HttpRequestInfo["base"]) {
	if (!base) return "none";
	return "env" in base ? `env:${base.env}` : `literal:${base.literal}`;
}

/** The ids from the start to `id`, following the way `reach` found it. */
function pathTo(reach: Map<string, Step>, id: string) {
	const ids: string[] = [];
	for (let at: string | null = id; at !== null; at = reach.get(at)?.from ?? null) ids.unshift(at);
	return ids;
}

function componentTree(idx: RecordsIndex, screenId: string) {
	let count = 0;
	let truncated = false;
	const seen = new Set([screenId]);
	const build = (id: string, depth: number): ComponentNode[] => {
		const children: ComponentNode[] = [];
		if (depth > COMPONENT_DEPTH) return children;
		for (const edge of idx.outgoing(id)) {
			const node = edge.kind === "renders" && !seen.has(edge.to) ? idx.node(edge.to) : undefined;
			if (node?.kind !== "component") continue;
			if (count >= COMPONENT_LIMIT) {
				truncated = true;
				break;
			}
			seen.add(node.id);
			count++;
			children.push({ ...refOf(node), renderedAt: edge.evidence ?? null, children: build(node.id, depth + 1) });
		}
		return children;
	};
	return { components: build(screenId, 1), truncated };
}

/**
 * What the lens views show, built from the analyzer's records. Pure: it reads
 * `graph.records` and `graph.projects` and nothing else, and every row carries
 * the source location it came from.
 */
export function createLensModel(graph: AtlasGraph, links: ProjectLink[] = []): LensModel {
	const idx = indexRecords(graph.records);
	const chainOf = createChainIndex(graph.records);
	const matches = matchCalls(idx.nodes, links);
	const hasServer = idx.nodes.some((node) => node.kind === "http_endpoint");
	const projects = graph.projects ?? [];
	const hasRecords = idx.nodes.length > 0;
	const ofKind = (kind: AtlasNode["kind"], scope: string | null) =>
		idx.nodes.filter((node) => node.kind === kind && inScope(node, scope));

	const callsFrom = (id: string) =>
		[...idx.reachFrom(id).keys()].flatMap((reached) => {
			const node = idx.node(reached);
			return node?.kind === "api_client_call" && node.request ? [node] : [];
		});
	const screenRow = (node: AtlasNode): ScreenRow => ({
		...refOf(node),
		calls: callsFrom(node.id).length,
		summary: node.summary,
	});

	let callers: Map<string, string[]> | null = null;
	const callersOf = (callId: string) => {
		if (!callers) {
			const built = new Map<string, string[]>();
			for (const screen of ofKind("screen", null))
				for (const call of callsFrom(screen.id)) built.set(call.id, [...(built.get(call.id) ?? []), screen.id]);
			callers = built;
		}
		return callers.get(callId) ?? [];
	};

	const callRow = (node: AtlasNode, via: string[] = []): CallRow => ({
		...refOf(node),
		request: node.request as HttpRequestInfo,
		via,
	});
	const apiRow = (node: AtlasNode): ApiCallRow => ({
		...refOf(node),
		request: node.request as HttpRequestInfo,
		callers: callersOf(node.id).length,
	});

	const screens = (scope: string | null) => {
		const groups = new Map<string, ScreenGroup>();
		const spansApps = new Set(ofKind("screen", scope).map((node) => node.projectId)).size > 1;
		for (const node of ofKind("screen", scope)) {
			const segment = segmentOf(node);
			const project = spansApps ? (projects.find((candidate) => candidate.id === node.projectId)?.name ?? null) : null;
			const key = `${project ?? ""}|${segment ?? "?"}`;
			const group = groups.get(key) ?? { key, segment, project, screens: [] };
			group.screens.push(screenRow(node));
			groups.set(key, group);
		}
		foldLoneScreens(groups);
		for (const group of groups.values()) group.screens.sort((a, b) => a.name.localeCompare(b.name));
		return [...groups.values()].sort(compareGroups);
	};

	const lenses = (scope: string | null): LensAvailability[] => {
		const screenCount = ofKind("screen", scope).length;
		const apiCount =
			ofKind("http_endpoint", scope).length + ofKind("api_client_call", scope).length + ofKind("job", scope).length;
		const journeyCount = ofKind("screen", scope).filter((node) => callsFrom(node.id).length > 0).length;
		const gap = (count: number, reason: LensGap): LensGap | undefined => {
			if (!hasRecords) return "noRecords";
			return count ? undefined : reason;
		};
		return [
			{ id: "screens", count: screenCount, gap: gap(screenCount, "noScreens") },
			{ id: "apis", count: apiCount, gap: gap(apiCount, "noApis") },
			{ id: "journeys", count: journeyCount, gap: gap(journeyCount, "noJourneys") },
			{ id: "files", count: 0 },
		];
	};

	const defaultLens = (): LensId => {
		const [screensLens, apisLens] = lenses(null);
		const hasFrontend = projects.length === 0 || projects.some((project) => project.kind === "frontend");
		if (!screensLens.gap && hasFrontend) return "screens";
		return apisLens.gap ? "files" : "apis";
	};

	const foundation = (screenId: string): ScreenFoundation | null => {
		const screen = idx.node(screenId);
		if (screen?.kind !== "screen") return null;
		const reach = idx.reachFrom(screenId);
		const reached = [...reach.keys()].flatMap((id) => idx.node(id) ?? []);

		const actions = reached.flatMap((node) =>
			idx.outgoing(node.id).flatMap((edge) => {
				const target = edge.kind === "triggers" ? idx.node(edge.to) : undefined;
				if (!target) return [];
				const at = edge.evidence ?? sourceOf(node);
				return [
					{
						id: target.id,
						name: target.name,
						owner: node.name,
						at,
						target: sourceOf(target),
						calls: callsFrom(target.id).length,
					},
				];
			}),
		);
		const calls = reached
			.filter((node) => node.kind === "api_client_call" && node.request)
			.map((node) =>
				callRow(
					node,
					pathTo(reach, node.id)
						.slice(1, -1)
						.map((id) => idx.node(id)?.name ?? id),
				),
			);
		return {
			screen: screenRow(screen),
			...componentTree(idx, screenId),
			actions,
			calls,
			files: [...new Set(reached.map((node) => node.path))].sort((a, b) => a.localeCompare(b)),
		};
	};

	const MAX_SERVER_STEPS = 15;

	/** From a matched call on into the route's code: the route, its handler, what that calls and the data it touches. */
	const serverSteps = (call: AtlasNode): { steps: TraceStep[]; truncated: boolean } | null => {
		const match = matches.byCall.get(call.id);
		if (!match) return null;
		const chain = chainOf(match.endpoint.id).steps;
		const shown = chain.slice(0, MAX_SERVER_STEPS).map((step): TraceStep => ({
			node: refOf(step.node),
			kind: step.node.kind,
			via: step.via,
			at: step.at,
			depth: step.depth - 1,
		}));
		const route: TraceStep = {
			node: { ...refOf(match.endpoint), confidence: match.confidence },
			kind: "http_endpoint",
			via: "routes_to",
			at: sourceOf(call),
			note: match.note,
			depth: 0,
		};
		return { steps: [route, ...shown], truncated: chain.length > shown.length };
	};

	const endOf = (call: AtlasNode, server: ReturnType<typeof serverSteps>): TraceEnd => {
		if (server) return { kind: "served", truncated: server.truncated };
		const why = matches.unmatched.get(call.id);
		if (why === "pathUnknown") return { kind: "pathUnknown" };
		if (why === "ambiguous") return { kind: "ambiguous" };
		return hasServer ? { kind: "noRoute" } : { kind: "noServer" };
	};

	const traces = (screenId: string): Trace[] => {
		const reach = idx.reachFrom(screenId);
		return callsFrom(screenId).map((call) => {
			const server = serverSteps(call);
			const clientSteps = pathTo(reach, call.id).flatMap((id) => {
				const node = idx.node(id);
				const via = reach.get(id)?.via ?? null;
				return node
					? [{ node: refOf(node), kind: node.kind, via: via?.kind ?? null, at: via?.evidence ?? sourceOf(node) }]
					: [];
			});
			return { call: callRow(call), steps: [...clientSteps, ...(server?.steps ?? [])], end: endOf(call, server) };
		});
	};

	const MAX_FLOW_STEPS = 60;

	const uiFlow = (screenId: string): EndpointChain | null => {
		if (idx.node(screenId)?.kind !== "screen") return null;
		const reach = idx.reachFrom(screenId);
		const steps: ChainStep[] = [];
		const seen = new Set([screenId]);
		let truncated = false;
		const add = (step: ChainStep) => {
			if (seen.has(step.node.id)) return false;
			if (steps.length >= MAX_FLOW_STEPS) {
				truncated = true;
				return false;
			}
			seen.add(step.node.id);
			steps.push(step);
			return true;
		};
		for (const call of callsFrom(screenId)) {
			const path = pathTo(reach, call.id);
			path.slice(1).forEach((id, at) => {
				const node = idx.node(id);
				const via = reach.get(id)?.via;
				if (!node) return;
				add({
					depth: at + 1,
					parentId: path[at],
					node,
					via: via?.kind ?? "calls",
					confidence: via?.confidence ?? node.confidence ?? "verified",
					at: via?.evidence ?? sourceOf(node),
				});
			});
			const match = matches.byCall.get(call.id);
			if (!match) continue;
			const entry = path.length;
			const routed = add({
				depth: entry,
				parentId: call.id,
				node: match.endpoint,
				via: "routes_to",
				confidence: match.confidence,
				at: sourceOf(call),
				note: match.note,
			});
			if (!routed) continue;
			const chain = chainOf(match.endpoint.id);
			for (const step of chain.steps.slice(0, MAX_SERVER_STEPS)) add({ ...step, depth: step.depth + entry });
			if (chain.steps.length > MAX_SERVER_STEPS) truncated = true;
		}
		return { rootId: screenId, steps, truncated };
	};

	const apis = (scope: string | null): ApiCatalog => {
		const hosts = new Map<string, ApiHostGroup>();
		for (const node of ofKind("api_client_call", scope)) {
			if (!node.request) continue;
			const key = hostKey(node.request.base);
			const group = hosts.get(key) ?? { key, host: node.request.base, calls: [] };
			group.calls.push(apiRow(node));
			hosts.set(key, group);
		}
		for (const group of hosts.values())
			group.calls.sort((a, b) => (a.request.path ?? "").localeCompare(b.request.path ?? ""));
		const groups = new Map<string, EndpointGroup>();
		for (const node of ofKind("http_endpoint", scope)) {
			const key = endpointGroupOf(node.name);
			groups.set(key, { key, endpoints: [...(groups.get(key)?.endpoints ?? []), endpointRow(node)] });
		}
		return {
			endpointGroups: [...groups.values()].sort((a, b) => a.key.localeCompare(b.key)),
			jobs: ofKind("job", scope).map(refOf),
			hosts: [...hosts.values()].sort((a, b) => a.key.localeCompare(b.key)),
		};
	};

	const projectRef = (id: string | undefined): ProjectRef | null => {
		const found = projects.find((candidate) => candidate.id === id);
		return found ? { id: found.id, name: found.name } : null;
	};

	const handlerAtOf = (endpoint: AtlasNode) => {
		const handler = idx.outgoing(endpoint.id).find((edge) => edge.kind === "handles");
		const handlerNode = handler && idx.node(handler.to);
		return handlerNode ? sourceOf(handlerNode) : null;
	};

	const serverOf = (call: AtlasNode): ServerMatch | null => {
		const match = matches.byCall.get(call.id);
		if (!match) return null;
		return {
			endpoint: endpointRow(match.endpoint),
			handlerAt: handlerAtOf(match.endpoint),
			confidence: match.confidence,
			basis: match.basis,
			note: match.note,
			client: projectRef(call.projectId),
			server: projectRef(match.endpoint.projectId),
			confirmed: links.some((link) => link.from === call.projectId && link.to === match.endpoint.projectId),
		};
	};

	const callersOfEndpoint = (endpointId: string): CallerRow[] =>
		(matches.byEndpoint.get(endpointId) ?? []).map((match) => ({
			...refOf(match.call),
			confidence: match.confidence,
			request: match.call.request as HttpRequestInfo,
			basis: match.basis,
			project: projectRef(match.call.projectId)?.name ?? null,
		}));

	const api = (id: string): ApiDetail | null => {
		const node = idx.node(id);
		if (node?.kind === "job") return { kind: "job", job: refOf(node), summary: node.summary };
		if (node?.kind === "http_endpoint")
			return {
				kind: "endpoint",
				endpoint: endpointRow(node),
				handlerAt: handlerAtOf(node),
				summary: node.summary,
				chain: chainOf(id),
				callers: callersOfEndpoint(id),
			};
		if (node?.kind !== "api_client_call" || !node.request) return null;
		const owner = idx.nodes.flatMap((candidate) =>
			idx.outgoing(candidate.id).some((edge) => edge.kind === "requests" && edge.to === id) ? [candidate] : [],
		)[0];
		return {
			kind: "call",
			call: apiRow(node),
			callers: callersOf(id)
				.flatMap((screenId) => idx.node(screenId) ?? [])
				.map(refOf),
			owner: owner ? refOf(owner) : null,
			server: serverOf(node),
			unmatched: matches.unmatched.get(id) ?? null,
		};
	};

	const journeys = (scope: string | null) =>
		ofKind("screen", scope)
			.map(screenRow)
			.filter((row) => row.calls > 0)
			.sort((a, b) => a.name.localeCompare(b.name));

	return {
		hasRecords,
		lenses,
		defaultLens,
		screens,
		journeys,
		foundation,
		uiFlow,
		traces,
		apis,
		api,
	};
}
