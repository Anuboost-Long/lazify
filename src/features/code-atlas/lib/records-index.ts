import type { AtlasEdge, AtlasGraph, AtlasNode, EdgeKind } from "./atlas-graph";

/** The relations that lead from a screen to the requests it makes, and from an endpoint to its handler. */
export const REACH_KINDS: ReadonlySet<EdgeKind> = new Set(["renders", "calls", "triggers", "requests", "handles"]);

const MAX_REACHED = 20000;

export interface Step {
	/** The edge taken to get here; null at the start. */
	via: AtlasEdge | null;
	/** The node before this one on the shortest way from the start. */
	from: string | null;
}

export interface RecordsIndex {
	nodes: AtlasNode[];
	node: (id: string) => AtlasNode | undefined;
	outgoing: (id: string) => AtlasEdge[];
	/** Everything reachable from `start` along renders, calls, triggers and requests, nearest first. */
	reachFrom: (start: string) => Map<string, Step>;
}

/** The V2 analyzer's nodes and edges, indexed once so a large project stays quick to browse. */
export function indexRecords(records: AtlasGraph["records"]): RecordsIndex {
	const nodes = records?.nodes ?? [];
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const out = new Map<string, AtlasEdge[]>();
	for (const edge of records?.edges ?? []) {
		if (!REACH_KINDS.has(edge.kind)) continue;
		const list = out.get(edge.from);
		if (list) list.push(edge);
		else out.set(edge.from, [edge]);
	}
	const reached = new Map<string, Map<string, Step>>();

	const reachFrom = (start: string) => {
		const known = reached.get(start);
		if (known) return known;
		const steps = new Map<string, Step>([[start, { via: null, from: null }]]);
		const queue = [start];
		for (const id of queue) {
			if (steps.size >= MAX_REACHED) break;
			for (const edge of out.get(id) ?? []) {
				if (steps.has(edge.to) || !byId.has(edge.to)) continue;
				steps.set(edge.to, { via: edge, from: id });
				queue.push(edge.to);
			}
		}
		reached.set(start, steps);
		return steps;
	};

	return { nodes, node: (id) => byId.get(id), outgoing: (id) => out.get(id) ?? [], reachFrom };
}
