import type { AtlasEdge, AtlasGraph, AtlasNode, Confidence, EdgeKind } from "./atlas-graph";

const CHAIN_KINDS: ReadonlySet<EdgeKind> = new Set(["handles", "calls", "reads", "writes", "triggers", "references"]);
const MAX_DEPTH = 6;
const MAX_STEPS = 80;

/** One hop below an endpoint: what is reached, how, and the source line that says so. */
export interface ChainStep {
	depth: number;
	/** The node this hop was reached from: the endpoint, or the step above. */
	parentId: string;
	node: AtlasNode;
	via: EdgeKind;
	confidence: Confidence;
	/** Where the hop is written: the call or the data access, not the callee. */
	at: { path: string; line: number };
	note?: string;
}

export interface EndpointChain {
	/** What the first hops leave from. */
	rootId: string;
	steps: ChainStep[];
	/** True when the depth or row limit cut the walk short; what's shown is still all verified source. */
	truncated: boolean;
}

/**
 * What an endpoint's handler goes on to call and the data it reads or writes, as
 * an ordered tree: each node once, where it is first reached. Pure, over the
 * analyzer's records.
 */
export function createChainIndex(records: AtlasGraph["records"]) {
	const nodes = new Map((records?.nodes ?? []).map((node) => [node.id, node]));
	const out = new Map<string, AtlasEdge[]>();
	for (const edge of records?.edges ?? []) {
		if (!CHAIN_KINDS.has(edge.kind)) continue;
		out.set(edge.from, [...(out.get(edge.from) ?? []), edge]);
	}
	for (const edges of out.values()) edges.sort((a, b) => (a.evidence?.line ?? 0) - (b.evidence?.line ?? 0));

	return (endpointId: string): EndpointChain => {
		const steps: ChainStep[] = [];
		const seen = new Set([endpointId]);
		let truncated = false;
		const visit = (id: string, depth: number) => {
			for (const edge of out.get(id) ?? []) {
				const node = nodes.get(edge.to);
				if (!node || seen.has(node.id)) continue;
				if (depth > MAX_DEPTH || steps.length >= MAX_STEPS) {
					truncated = true;
					continue;
				}
				seen.add(node.id);
				const fromNode = nodes.get(id);
				steps.push({
					depth,
					parentId: id,
					node,
					via: edge.kind,
					confidence: edge.confidence,
					at: edge.evidence ?? { path: fromNode?.path ?? node.path, line: node.startLine ?? 1 },
					note: edge.note,
				});
				visit(node.id, depth + 1);
			}
		};
		visit(endpointId, 1);
		return { rootId: endpointId, steps, truncated };
	};
}
