import type { AtlasEdge, AtlasNode, Confidence } from "./atlas-graph";

/** An app the user confirmed talks to a server in the workspace: `from` calls `to`. Both are project ids. */
export interface ProjectLink {
	from: string;
	to: string;
}

export type MatchBasis = "exact" | "suffix";

export interface CallMatch {
	call: AtlasNode;
	endpoint: AtlasNode;
	basis: MatchBasis;
	confidence: Confidence;
	/** How the match was made and what is still unproven, in words. */
	note: string;
	/** Leading segments the server's path has beyond the client's, assumed to be part of the base URL. */
	skipped: number;
}

/** Why a call has no server route, for the trace to say. */
export type Unmatched = "pathUnknown" | "noRoute" | "ambiguous";

export interface Matches {
	byCall: Map<string, CallMatch>;
	unmatched: Map<string, Unmatched>;
	/** Matches grouped by the endpoint they lead to. */
	byEndpoint: Map<string, CallMatch[]>;
	edges: AtlasEdge[];
}

const PARAM = "*";

/** A path's segments with every `{value}` or `{id:int}` as one wildcard, compared without case, query or trailing slash. */
function segmentsOf(path: string) {
	return path
		.split("?")[0]
		.split("/")
		.filter(Boolean)
		.map((segment) => (segment.startsWith("{") && segment.endsWith("}") ? PARAM : segment.toLowerCase()));
}

interface Fit {
	basis: MatchBasis;
	literals: number;
	skipped: number;
}

/** How a client path lines up with a server path: segment for segment, or against the tail of a longer one. */
function fit(client: string[], server: string[]): Fit | null {
	const skipped = server.length - client.length;
	if (skipped < 0 || client.length === 0) return null;
	const tail = server.slice(skipped);
	let literals = 0;
	for (const [at, segment] of client.entries()) {
		if (segment === PARAM || tail[at] === PARAM) continue;
		if (segment !== tail[at]) return null;
		literals++;
	}
	if (skipped > 0 && literals === 0) return null;
	return { basis: skipped === 0 ? "exact" : "suffix", literals, skipped };
}

const rank = (found: Fit) => (found.basis === "exact" ? 0 : 1);
const better = (a: Fit, b: Fit) => rank(a) - rank(b) || b.literals - a.literals || a.skipped - b.skipped;

interface Server {
	node: AtlasNode;
	verb: string;
	segments: string[];
}

function serversOf(nodes: AtlasNode[]): Server[] {
	return nodes
		.filter((node) => node.kind === "http_endpoint")
		.map((node) => {
			const space = node.name.indexOf(" ");
			return { node, verb: node.name.slice(0, space), segments: segmentsOf(node.name.slice(space + 1)) };
		});
}

function noteFor(basis: MatchBasis, skipped: number, confirmed: boolean) {
	const plural = skipped === 1 ? "" : "s";
	const how =
		basis === "exact"
			? "Same method and path."
			: `Same method and path, with ${skipped} more leading segment${plural} on the server, assumed to be part of the base URL.`;
	const proof = confirmed
		? "You confirmed this app calls that server."
		: "Nothing in the code shows which server the base URL points to.";
	return `${how} ${proof}`;
}

/**
 * Pairs each client call with the server route it reaches: same method (or a route
 * open to any), and a path that lines up segment for segment, or against the tail of a
 * longer one. A tie is left unmatched, never guessed. A match is `verified` only when
 * the user confirmed that the calling app talks to that server and the path is exact;
 * otherwise it is `inferred`, because the base URL's value is never read.
 */
export function matchCalls(nodes: AtlasNode[], links: ProjectLink[]): Matches {
	const servers = serversOf(nodes);
	const confirmed = new Set(links.map((link) => `${link.from}>${link.to}`));
	const result: Matches = { byCall: new Map(), unmatched: new Map(), byEndpoint: new Map(), edges: [] };

	for (const call of nodes) {
		if (call.kind !== "api_client_call" || !call.request) continue;
		const { method, path } = call.request;
		if (path === null) {
			result.unmatched.set(call.id, "pathUnknown");
			continue;
		}
		const client = segmentsOf(path);
		const candidates = servers.flatMap((server) => {
			const found =
				method === null || server.verb === "ANY" || server.verb === method ? fit(client, server.segments) : null;
			return found ? [{ server, found }] : [];
		});
		candidates.sort((a, b) => better(a.found, b.found));
		const [best, next] = candidates;
		if (!best) {
			result.unmatched.set(call.id, "noRoute");
			continue;
		}
		if (next && better(best.found, next.found) === 0) {
			result.unmatched.set(call.id, "ambiguous");
			continue;
		}
		const isConfirmed = confirmed.has(`${call.projectId}>${best.server.node.projectId}`);
		const match: CallMatch = {
			call,
			endpoint: best.server.node,
			basis: best.found.basis,
			confidence: isConfirmed && best.found.basis === "exact" ? "verified" : "inferred",
			note: noteFor(best.found.basis, best.found.skipped, isConfirmed),
			skipped: best.found.skipped,
		};
		result.byCall.set(call.id, match);
		result.byEndpoint.set(match.endpoint.id, [...(result.byEndpoint.get(match.endpoint.id) ?? []), match]);
		result.edges.push({
			id: `routes_to:${call.id}->${match.endpoint.id}`,
			from: call.id,
			to: match.endpoint.id,
			kind: "routes_to",
			confidence: match.confidence,
			evidence: { path: call.path, line: call.startLine ?? 1 },
			note: match.note,
		});
	}
	return result;
}
