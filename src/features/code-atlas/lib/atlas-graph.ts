export type NodeKind =
	| "package"
	| "directory"
	| "file"
	| "module"
	| "class"
	| "function"
	| "route"
	| "type"
	| "external"
	| "workspace"
	| "project"
	| "screen"
	| "component"
	| "symbol"
	| "api_client_call"
	| "http_endpoint"
	| "graphql_operation"
	| "rpc_method"
	| "event_handler"
	| "job"
	| "service"
	| "data_access"
	| "external_system";

export type EdgeKind =
	| "contains"
	| "imports"
	| "exports"
	| "calls"
	| "implements"
	| "routes_to"
	| "reads"
	| "writes"
	| "references"
	| "renders"
	| "triggers"
	| "requests"
	| "handles"
	| "returns"
	| "publishes"
	| "consumes"
	| "depends_on";

/** `inferred` hops are drawn dashed and never presented as a verified path. */
export type Confidence = "verified" | "inferred" | "observed";

/** `unknown` is a folder whose name says nothing about its job; it's drawn grey. */
export type DistrictRole = "ui" | "controllers" | "api" | "services" | "data" | "unknown";

export interface SourceLocation {
	path: string;
	line: number;
}

/** What a stretch of a function's body does, from a closed list; each is read from the syntax or a well-known name. */
export type BlockKind = "auth" | "validate" | "guard" | "load" | "build" | "save"
	| "call_out"
	| "notify"
	| "navigate"
	| "update_state"
	| "store_local"
	| "answer";

/** A run of statements in a function that does one job. `subject` is what it acts on, when the code names it. */
export interface BodyBlock {
	kind: BlockKind;
	startLine: number;
	endLine: number;
	subject?: string;
	/** `inferred` when only a name pattern (such as `Get*`) says so. */
	confidence: Confidence;
}

export interface AtlasNode {
	/** Stable across refreshes; positions are derived from it, never the other way round. */
	id: string;
	kind: NodeKind;
	name: string;
	path: string;
	parentId: string | null;
	startLine?: number;
	endLine?: number;
	summary?: string;
	/** Line count of a scanned file; absent when it isn't known. */
	lines?: number;
	/** Written by a coding agent through the atlas tools: shown as the agent's, never as a scanned fact. */
	agentNote?: string;
	/** The detected project this node belongs to; absent on nodes from before project detection. */
	projectId?: string;
	language?: string;
	framework?: string;
	/** How sure the analyzer is that this node is what it says; absent on scanned files and folders. */
	confidence?: Confidence;
	/** On `api_client_call` nodes: the request the call site makes. */
	request?: HttpRequestInfo;
	/** On functions: the jobs its body does, in order. */
	blocks?: BodyBlock[];
	/** On `http_endpoint` nodes: the handler and the auth the code declares. */
	endpoint?: EndpointInfo;
}

export interface AtlasEdge {
	id: string;
	from: string;
	to: string;
	kind: EdgeKind;
	confidence: Confidence;
	/** A verified edge always has one; an edge without it is shown as unresolved. */
	evidence?: SourceLocation;
	note?: string;
}

/** A projection over the graph: which directory node reads as which kind of district. */
export interface AtlasDistrict {
	nodeId: string;
	role: DistrictRole;
	description: string;
}

export interface AtlasJourney {
	id: string;
	title: string;
	/** Edge ids in the order a request travels them. */
	edgeIds: string[];
	/** Recorded by a coding agent rather than found by the scanner. */
	byAgent?: boolean;
}

export type ProjectKind = "frontend" | "backend" | "library" | "unclassified";

/** What the scanner can say about a project today; `none` means files are listed but nothing is analyzed. */
export type AnalysisLevel = "calls" | "routes" | "screens" | "imports" | "none";

/** What a backend endpoint says about itself in code. */
export interface EndpointInfo {
	/** `DiscountController.HandleGetDiscountByRole`. */
	handler: string;
	/** `required` for `[Authorize]`, `anonymous` for `[AllowAnonymous]`; null when no attribute says either. */
	auth: "required" | "anonymous" | null;
}

/** An HTTP request as the client code writes it. The path is kept as written; matching normalizes it later. */
export interface HttpRequestInfo {
	/** Null when neither the call site nor the wrapper settles it. */
	method: string | null;
	/** Where the host comes from. An env variable's value is never read, so it stays a name. */
	base: { env: string } | { literal: string } | null;
	/** `Policy/PrintTRV/{policyId}`: `{x}` stands for a value only known at run time. Null when nothing of it is known. */
	path: string | null;
}

/** An app or package found from its manifest, not from its folder name. */
export interface AtlasProject {
	/** `project:<folder relative to the workspace>`, stable across scans. */
	id: string;
	name: string;
	/** Folder relative to the workspace root; "." for the root. */
	dir: string;
	kind: ProjectKind;
	language: string;
	/** Absent when the manifest names no framework we recognise. */
	framework?: string;
	/** The manifest lines or files that led to this classification. */
	evidence: SourceLocation[];
	/** Set when `kind` is "unclassified": what would settle it. */
	missingEvidence?: string;
	analysis: AnalysisLevel;
	analysisVersion: number;
	/** Calls into project code the analyzer couldn't trace, so requests behind them may be missing. Absent when not analyzed. */
	unfollowedCalls?: number;
}

export interface AtlasGraph {
	/** `root` is the project folder on disk; the sample has none. */
	project: { name: string; simulated: boolean; root?: string };
	nodes: AtlasNode[];
	edges: AtlasEdge[];
	districts: AtlasDistrict[];
	journeys: AtlasJourney[];
	/** Apps and packages found in the workspace; absent on the sample and on graphs saved before detection. */
	projects?: AtlasProject[];
	/**
	 * Screens, components and their relations from the V2 analyzer. Kept apart from
	 * `nodes` and `edges` until the lens views read them, so the folder views stay as they are.
	 */
	records?: { nodes: AtlasNode[]; edges: AtlasEdge[] };
}

export interface AtlasLink {
	from: string;
	to: string;
	count: number;
	confidence: Confidence;
}

export interface JourneyStep {
	edge: AtlasEdge;
	from: AtlasNode;
	to: AtlasNode;
	/** The file the step happens in — where its waypoint stands in the world. */
	fileId: string;
}

export interface AtlasIndex {
	graph: AtlasGraph;
	node: (id: string) => AtlasNode | undefined;
	children: (id: string) => AtlasNode[];
	fileOf: (id: string) => AtlasNode | undefined;
	districtOf: (id: string) => AtlasDistrict | undefined;
	/** Every file under a folder (a district or one inside it), at any depth. */
	filesIn: (folderId: string) => AtlasNode[];
	/** Which of a folder's direct children (a subfolder or a file) holds this node, if any. */
	childUnder: (id: string, folderId: string) => string | null;
	edgesOf: (id: string) => { incoming: AtlasEdge[]; outgoing: AtlasEdge[] };
	districtLinks: AtlasLink[];
	/**
	 * Links between the direct children of an open folder. A link leaving it ends
	 * at the other district's id, or at the folder's parent when it stays in the
	 * same district: the gates of that folder's blueprint.
	 */
	sceneLinks: (folderId: string) => AtlasLink[];
	journeySteps: (journeyId: string) => JourneyStep[];
	search: (query: string) => AtlasNode[];
}

const weaker = (a: Confidence, b: Confidence): Confidence => (a === "inferred" || b === "inferred" ? "inferred" : a);

export function indexGraph(graph: AtlasGraph): AtlasIndex {
	const byId = new Map(graph.nodes.map((node) => [node.id, node]));
	const childrenOf = new Map<string, AtlasNode[]>();
	for (const node of graph.nodes) {
		if (!node.parentId) continue;
		childrenOf.set(node.parentId, [...(childrenOf.get(node.parentId) ?? []), node]);
	}
	const districtByNode = new Map(graph.districts.map((district) => [district.nodeId, district]));

	const ancestor = (id: string, matches: (node: AtlasNode) => boolean) => {
		let node = byId.get(id);
		while (node && !matches(node)) node = node.parentId ? byId.get(node.parentId) : undefined;
		return node;
	};
	const fileOf = (id: string) => ancestor(id, (node) => node.kind === "file");
	const districtOf = (id: string) => {
		const node = ancestor(id, (candidate) => districtByNode.has(candidate.id));
		return node && districtByNode.get(node.id);
	};

	const relationEdges = graph.edges.filter((edge) => edge.kind !== "contains");

	// An edge belongs to the node it touches and to that node's file, found once here rather than on every lookup.
	const incomingTo = new Map<string, AtlasEdge[]>();
	const outgoingFrom = new Map<string, AtlasEdge[]>();
	const addEdge = (map: Map<string, AtlasEdge[]>, key: string, edge: AtlasEdge) => {
		const edges = map.get(key);
		if (edges) edges.push(edge);
		else map.set(key, [edge]);
	};
	for (const edge of relationEdges) {
		for (const [map, end] of [
			[incomingTo, edge.to],
			[outgoingFrom, edge.from],
		] as const) {
			addEdge(map, end, edge);
			const owner = fileOf(end)?.id;
			if (owner && owner !== end) addEdge(map, owner, edge);
		}
	}

	const childUnder = (id: string, folderId: string) => {
		let node = byId.get(id);
		while (node) {
			if (node.parentId === folderId) return node.id;
			node = node.parentId ? byId.get(node.parentId) : undefined;
		}
		return null;
	};
	const filesUnder = new Map<string, AtlasNode[]>();
	const filesIn = (folderId: string) => {
		const cached = filesUnder.get(folderId);
		if (cached) return cached;
		const files = graph.nodes
			.filter((node) => node.kind === "file" && childUnder(node.id, folderId))
			.sort((a, b) => a.path.localeCompare(b.path));
		filesUnder.set(folderId, files);
		return files;
	};

	/** Folds edges into one link per (from, to) pair of whatever `endOf` maps each end to. */
	const aggregate = (edges: AtlasEdge[], endOf: (id: string) => string | undefined) => {
		const links = new Map<string, AtlasLink>();
		for (const edge of edges) {
			const from = endOf(edge.from);
			const to = endOf(edge.to);
			if (!from || !to || from === to) continue;
			const key = `${from}->${to}`;
			const link = links.get(key);
			links.set(
				key,
				link
					? { ...link, count: link.count + 1, confidence: weaker(link.confidence, edge.confidence) }
					: { from, to, count: 1, confidence: edge.confidence },
			);
		}
		return [...links.values()];
	};

	return {
		graph,
		node: (id) => byId.get(id),
		children: (id) => childrenOf.get(id) ?? [],
		fileOf,
		districtOf,
		filesIn,
		childUnder,
		edgesOf: (id) => ({ incoming: incomingTo.get(id) ?? [], outgoing: outgoingFrom.get(id) ?? [] }),
		districtLinks: aggregate(relationEdges, (id) => districtOf(id)?.nodeId),
		sceneLinks: (folderId) => {
			const district = districtOf(folderId)?.nodeId;
			const parent = byId.get(folderId)?.parentId ?? null;
			const endOf = (id: string) => {
				const child = childUnder(id, folderId);
				if (child) return child;
				const other = districtOf(id)?.nodeId;
				return other === district ? (parent ?? undefined) : other;
			};
			return aggregate(
				relationEdges.filter((edge) => childUnder(edge.from, folderId) || childUnder(edge.to, folderId)),
				endOf,
			);
		},
		journeySteps: (journeyId) => {
			const journey = graph.journeys.find((candidate) => candidate.id === journeyId);
			return (journey?.edgeIds ?? []).flatMap((edgeId) => {
				const edge = graph.edges.find((candidate) => candidate.id === edgeId);
				const from = edge && byId.get(edge.from);
				const to = edge && byId.get(edge.to);
				const file = from && fileOf(from.id);
				return edge && from && to && file ? [{ edge, from, to, fileId: file.id }] : [];
			});
		},
		search: (query) => {
			const needle = query.trim().toLowerCase();
			if (!needle) return [];
			return graph.nodes
				.filter((node) => node.kind !== "directory" || districtByNode.has(node.id))
				.filter((node) => node.name.toLowerCase().includes(needle) || node.path.toLowerCase().includes(needle))
				.sort(
					(a, b) => Number(!a.name.toLowerCase().startsWith(needle)) - Number(!b.name.toLowerCase().startsWith(needle)),
				)
				.slice(0, 8);
		},
	};
}
