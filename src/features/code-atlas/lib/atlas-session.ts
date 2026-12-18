import type { AtlasEdge, AtlasGraph, AtlasJourney } from "./atlas-graph";

/** What agents have added to one project's map. Kept apart from the scan, which it never overwrites. */
interface AgentNotes {
	notes: Map<string, string>;
	journeys: AtlasJourney[];
	edges: AtlasEdge[];
}

export interface AtlasSession {
	/** The scanned map Code Atlas is showing, before anything an agent added. */
	graph: AtlasGraph | null;
	warnings: string[];
	/** Off by default: agents may read the map, but only change it once the user allows it. */
	agentsMayEdit: boolean;
	version: number;
}

let session: AtlasSession = { graph: null, warnings: [], agentsMayEdit: false, version: 0 };
/** Per project, so switching projects and back keeps what agents wrote for each. Lost when Lazify quits. */
const notesByProject = new Map<string, AgentNotes>();
const listeners = new Set<() => void>();

const projectKey = (graph: AtlasGraph) => graph.project.root ?? graph.project.name;

function changed(patch: Partial<AtlasSession> = {}) {
	session = { ...session, ...patch, version: session.version + 1 };
	for (const listener of listeners) listener();
}

export function subscribeAtlasSession(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function atlasSession() {
	return session;
}

/** Called by the page whenever it shows a project, so agents see the same map the user does. */
export function showAtlasGraph(graph: AtlasGraph, warnings: string[]) {
	if (session.graph === graph) return;
	changed({ graph, warnings });
}

export function setAgentsMayEdit(allowed: boolean) {
	changed({ agentsMayEdit: allowed });
}

function notesFor(graph: AtlasGraph) {
	const key = projectKey(graph);
	const existing = notesByProject.get(key);
	if (existing) return existing;
	const created: AgentNotes = { notes: new Map(), journeys: [], edges: [] };
	notesByProject.set(key, created);
	return created;
}

export function addAgentNote(nodeId: string, note: string) {
	if (!session.graph) return;
	notesFor(session.graph).notes.set(nodeId, note);
	changed();
}

export function addAgentJourney(journey: AtlasJourney, newEdges: AtlasEdge[]) {
	if (!session.graph) return;
	const notes = notesFor(session.graph);
	notes.edges.push(...newEdges.filter((edge) => !notes.edges.some((known) => known.id === edge.id)));
	notes.journeys = [...notes.journeys.filter((known) => known.id !== journey.id), journey];
	changed();
}

/** The scanned graph with what agents added laid over it, each addition marked as the agent's. */
export function withAgentNotes(graph: AtlasGraph): AtlasGraph {
	const notes = notesByProject.get(projectKey(graph));
	if (!notes) return graph;
	return {
		...graph,
		nodes: graph.nodes.map((node) => {
			const agentNote = notes.notes.get(node.id);
			return agentNote ? { ...node, agentNote } : node;
		}),
		edges: [...graph.edges, ...notes.edges],
		journeys: [...graph.journeys, ...notes.journeys],
	};
}
