import type { BodyBlock, Confidence, EdgeKind } from "./atlas-graph";
import type { EndpointChain } from "./endpoint-chain";

export type FlowLayer =
	| "screen"
	| "component"
	| "request"
	| "endpoint"
	| "controller"
	| "service"
	| "repository"
	| "helper"
	| "function"
	| "table";

export interface FlowNode {
	id: string;
	/** `Class.Method`, or the endpoint's `VERB /path`, or a table name. */
	name: string;
	layer: FlowLayer;
	x: number;
	y: number;
	confidence: Confidence;
	/** Where the node itself is declared. */
	at: { path: string; line: number } | null;
	/** What its body does, in order; empty when the analyzer read none. */
	blocks: BodyBlock[];
}

export interface FlowEdge {
	from: string;
	to: string;
	via: EdgeKind;
	confidence: Confidence;
}

export interface Flow {
	nodes: FlowNode[];
	edges: FlowEdge[];
	width: number;
	height: number;
}

export const FLOW_NODE_WIDTH = 208;
export const FLOW_NODE_HEIGHT = 44;
export const FLOW_COLUMN_GAP = 56;
export const FLOW_ROW_GAP = 10;

function layerOf(name: string, kind: string): FlowLayer {
	if (kind === "data_access") return "table";
	if (kind === "screen") return "screen";
	if (kind === "component") return "component";
	if (kind === "api_client_call") return "request";
	if (kind === "http_endpoint") return "endpoint";
	const owner = name.split(".")[0];
	if (owner.endsWith("Controller")) return "controller";
	if (owner.endsWith("Service")) return "service";
	if (/(?:Repository|Repo|Store|Dao|DbContext)$/.test(owner)) return "repository";
	if (/(?:Helper|Helpers|Util|Utils|Utility|Mapper|Validator|Extensions)$/.test(owner)) return "helper";
	return "function";
}

/**
 * Lays an endpoint's chain out left to right: one column per hop away from the
 * root, each node centred on the nodes it leads to. Pure; positions are pixels.
 */
export function flowLayout(
	chain: EndpointChain,
	root: { name: string; at?: { path: string; line: number } },
	rootLayer: FlowLayer = "endpoint",
): Flow {
	const children = new Map<string, typeof chain.steps>();
	for (const step of chain.steps) children.set(step.parentId, [...(children.get(step.parentId) ?? []), step]);

	const nodes: FlowNode[] = [];
	const edges: FlowEdge[] = [];
	let nextRow = 0;
	let columns = 1;
	const rowStep = FLOW_NODE_HEIGHT + FLOW_ROW_GAP;
	const columnStep = FLOW_NODE_WIDTH + FLOW_COLUMN_GAP;

	const place = (spec: Omit<FlowNode, "x" | "y">, column: number, below: typeof chain.steps) => {
		columns = Math.max(columns, column + 1);
		const slot = nodes.length;
		nodes.push({ ...spec, x: column * columnStep, y: 0 });
		const rows = below.map((step) => {
			edges.push({ from: spec.id, to: step.node.id, via: step.via, confidence: step.confidence });
			return placeStep(step, column + 1);
		});
		const first = rows[0];
		const last = rows.at(-1);
		nodes[slot].y = first === undefined || last === undefined ? nextRow++ * rowStep : ((first + last) / 2) * rowStep;
		return nodes[slot].y / rowStep;
	};

	const placeStep = (step: (typeof chain.steps)[number], column: number) =>
		place(
			{
				id: step.node.id,
				name: step.node.name,
				layer: layerOf(step.node.name, step.node.kind),
				confidence: step.confidence,
				at: { path: step.node.path, line: step.node.startLine ?? 1 },
				blocks: step.node.blocks ?? [],
			},
			column,
			children.get(step.node.id) ?? [],
		);

	place(
		{ id: chain.rootId, name: root.name, layer: rootLayer, confidence: "verified", at: root.at ?? null, blocks: [] },
		0,
		children.get(chain.rootId) ?? [],
	);
	return {
		nodes,
		edges,
		width: columns * columnStep - FLOW_COLUMN_GAP,
		height: Math.max(nextRow, 1) * rowStep - FLOW_ROW_GAP,
	};
}

const WHOLE_NAME_LAYERS: ReadonlySet<FlowLayer> = new Set(["screen", "request", "endpoint", "table"]);

/** What a node is called on screen: routes, requests and tables whole, `Class.Method` as the method. */
export function displayName(node: Pick<FlowNode, "name" | "layer">) {
	return WHOLE_NAME_LAYERS.has(node.layer) ? node.name : node.name.slice(node.name.lastIndexOf(".") + 1);
}
