import {
	describeEndpoint,
	describeScreen,
	findRecords,
	inspectRecord,
	listEndpoints,
	listScreens,
	projectsSummary,
	briefRecord,
} from "./atlas-agent-records";
import { indexGraph, type AtlasEdge, type AtlasIndex, type AtlasNode } from "./atlas-graph";
import { orderedChildren } from "./atlas-layout";
import { addAgentJourney, addAgentNote, atlasSession, withAgentNotes } from "./atlas-session";

export interface AtlasTool {
	name: string;
	description: string;
	inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
	/** Changes the map: refused unless the user has let agents edit it. */
	edits?: boolean;
	execute: (args: Record<string, unknown>, index: AtlasIndex) => unknown;
}

/** Results stay small enough for an agent's context: lists are capped, and say so. */
const LIST_LIMIT = 40;

const text = (args: Record<string, unknown>, key: string) => {
	const value = args[key];
	if (typeof value !== "string" || !value.trim()) throw new Error(`"${key}" must be a non-empty string.`);
	return value.trim();
};

const nodeOrThrow = (index: AtlasIndex, id: string) => {
	const node = index.node(id);
	if (!node) throw new Error(`No node "${id}". Use atlas_find to look up ids.`);
	return node;
};

const brief = (node: AtlasNode) => ({ id: node.id, kind: node.kind, name: node.name, path: node.path });

const capped = <T>(items: T[]) =>
	items.length > LIST_LIMIT ? { items: items.slice(0, LIST_LIMIT), omitted: items.length - LIST_LIMIT } : { items };

const evidenceOf = (edge: AtlasEdge, otherEnd: AtlasNode | undefined) => ({
	kind: edge.kind,
	other: otherEnd ? brief(otherEnd) : edge.to,
	confidence: edge.confidence,
	evidence: edge.evidence ? `${edge.evidence.path}:${edge.evidence.line}` : null,
	note: edge.note,
});

export const atlasTools: AtlasTool[] = [
	{
		name: "atlas_overview",
		description:
			"The project open in Lazify's Code Atlas: its districts (top-level areas of the code), their roles and file counts, and what the scan couldn't map. Start here.",
		inputSchema: { type: "object", properties: {} },
		execute: (_args, index) => ({
			project: index.graph.project.name,
			sample: index.graph.project.simulated,
			districts: index.graph.districts.map((district) => ({
				...brief(nodeOrThrow(index, district.nodeId)),
				role: district.role,
				files: index.filesIn(district.nodeId).length,
				agentNote: index.node(district.nodeId)?.agentNote,
			})),
			journeys: index.graph.journeys.map((journey) => ({
				id: journey.id,
				title: journey.title,
				byAgent: !!journey.byAgent,
			})),
			projects: projectsSummary(index.graph),
			warnings: atlasSession().warnings,
			scope:
				"Imports between files and exported symbols are mapped. Where a project was analyzed, atlas_projects says how deep: screens, API calls and the code behind endpoints are in atlas_screens, atlas_endpoints and their detail tools.",
		}),
	},
	{
		name: "atlas_find",
		description:
			"Find files, folders and exported symbols by name or path. Returns ids to use with the other atlas tools.",
		inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
		execute: (args, index) => {
			const needle = text(args, "query").toLowerCase();
			const matches = index.graph.nodes.filter(
				(node) => node.name.toLowerCase().includes(needle) || node.path.toLowerCase().includes(needle),
			);
			const found = { ...capped(matches.map(brief)) };
			const routes = index.graph.records ? findRecords(index.graph, needle) : [];
			return routes.length ? { ...found, routes: capped(routes.map(briefRecord)) } : found;
		},
	},
	{
		name: "atlas_inspect",
		description:
			"One node in detail: where it is, its exported symbols with line ranges, and what it imports and what imports it, each with the file and line that proves it.",
		inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
		execute: (args, index) => {
			const id = text(args, "id");
			const record = index.node(id) ? null : inspectRecord(index.graph, id);
			if (record) return record;
			const node = nodeOrThrow(index, id);
			const { incoming, outgoing } = index.edgesOf(node.id);
			return {
				...brief(node),
				district: index.districtOf(node.id)?.nodeId ?? null,
				summary: node.summary,
				agentNote: node.agentNote,
				symbols: index
					.children(node.id)
					.filter((child) => child.kind !== "file" && child.kind !== "directory")
					.map((symbol) => ({ name: symbol.name, kind: symbol.kind, lines: [symbol.startLine, symbol.endLine] })),
				uses: capped(outgoing.map((edge) => evidenceOf(edge, index.node(edge.to)))),
				usedBy: capped(incoming.map((edge) => evidenceOf(edge, index.node(edge.from)))),
			};
		},
	},
	{
		name: "atlas_folder",
		description: "What a district or folder holds: its subfolders and files, A to Z, with file counts.",
		inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
		execute: (args, index) => {
			const folder = nodeOrThrow(index, text(args, "id"));
			if (folder.kind !== "directory") throw new Error(`"${folder.id}" is a ${folder.kind}, not a folder.`);
			return capped(
				orderedChildren(index, folder.id).map((child) => ({
					...brief(child),
					files: child.kind === "directory" ? index.filesIn(child.id).length : undefined,
				})),
			);
		},
	},
	{
		name: "atlas_projects",
		description:
			"The apps and services found in the workspace from their manifests: language, framework, how deeply each was analyzed, and how many screens, endpoints, API calls and jobs were found in it.",
		inputSchema: { type: "object", properties: {} },
		execute: (_args, index) => capped(projectsSummary(index.graph)),
	},
	{
		name: "atlas_screens",
		description:
			"The screens a front-end project exposes, with the source line of each and how many API calls it reaches. Optionally filter by text in the route or path, or by project name.",
		inputSchema: { type: "object", properties: { query: { type: "string" }, project: { type: "string" } } },
		execute: (args, index) => listScreens(index.graph, args),
	},
	{
		name: "atlas_screen",
		description:
			"One screen in detail: the components it renders, the actions it handles, each API call it makes, and for each call the journey: the call, the server route it reaches, the handler and what that goes on to call and touch, every step with the file and line that shows it and whether it is verified or inferred.",
		inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
		execute: (args, index) => {
			const id = text(args, "id");
			const screen = describeScreen(index.graph, id);
			if (!screen) throw new Error(`No screen "${id}". atlas_screens lists them.`);
			return screen;
		},
	},
	{
		name: "atlas_endpoints",
		description:
			"The HTTP endpoints a back-end project serves: method and effective path, handler, auth the code declares, and how many client calls reach each. Optionally filter by text in the route, handler or path, or by project name.",
		inputSchema: { type: "object", properties: { query: { type: "string" }, project: { type: "string" } } },
		execute: (args, index) => listEndpoints(index.graph, args),
	},
	{
		name: "atlas_endpoint",
		description:
			"What happens when an endpoint is called: its route and auth, the handler, what the handler goes on to call (services, helpers) and the data it reads or writes, each step with its file and line, and which client calls reach it. Use atlas_endpoints or atlas_find to get the id.",
		inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
		execute: (args, index) => {
			const id = text(args, "id");
			const endpoint = describeEndpoint(index.graph, id);
			if (!endpoint) throw new Error(`No endpoint "${id}". atlas_endpoints lists them.`);
			return endpoint;
		},
	},
	{
		name: "atlas_describe",
		description:
			"Write a short note on a district, folder or file explaining what it's for. Shown in Code Atlas as yours, beside the scanned facts, never replacing them.",
		inputSchema: {
			type: "object",
			properties: { id: { type: "string" }, note: { type: "string" } },
			required: ["id", "note"],
		},
		edits: true,
		execute: (args, index) => {
			const node = nodeOrThrow(index, text(args, "id"));
			addAgentNote(node.id, text(args, "note").slice(0, 600));
			return { saved: node.id };
		},
	},
	{
		name: "atlas_record_journey",
		description:
			"Record the path a request takes through the code, as ordered hops between node ids. Hops the scan already found keep their evidence; any other hop is marked inferred. The user sees it as a journey through the city, labelled as yours.",
		inputSchema: {
			type: "object",
			properties: {
				title: { type: "string", description: 'What starts the journey, e.g. "POST /orders".' },
				hops: {
					type: "array",
					items: {
						type: "object",
						properties: { from: { type: "string" }, to: { type: "string" }, note: { type: "string" } },
						required: ["from", "to"],
					},
				},
			},
			required: ["title", "hops"],
		},
		edits: true,
		execute: (args, index) => {
			const title = text(args, "title");
			const hops = Array.isArray(args.hops) ? (args.hops as Record<string, unknown>[]) : [];
			if (!hops.length) throw new Error('"hops" must list at least one { from, to }.');
			const added: AtlasEdge[] = [];
			const edgeIds = hops.map((hop) => {
				const from = nodeOrThrow(index, text(hop, "from"));
				const to = nodeOrThrow(index, text(hop, "to"));
				const known = index.graph.edges.find(
					(edge) => edge.kind !== "contains" && edge.from === from.id && edge.to === to.id,
				);
				if (known) return known.id;
				const edge: AtlasEdge = {
					id: `agent:${from.id}->${to.id}`,
					from: from.id,
					to: to.id,
					kind: "calls",
					confidence: "inferred",
					note: typeof hop.note === "string" ? `${hop.note} (recorded by an agent)` : "Recorded by an agent.",
				};
				added.push(edge);
				return edge.id;
			});
			const id = `agent-journey:${title.toLowerCase().replace(/\W+/g, "-")}`;
			addAgentJourney({ id, title, edgeIds, byAgent: true }, added);
			return { saved: id, hops: edgeIds.length, inferredHops: added.length };
		},
	},
];

/** The index the tools read: the map on screen, with what agents added. Rebuilt only when either changes. */
let indexed: { version: number; index: AtlasIndex } | null = null;
export function sessionIndex(): AtlasIndex | null {
	const { graph, version } = atlasSession();
	if (!graph) return null;
	if (indexed?.version !== version) indexed = { version, index: indexGraph(withAgentNotes(graph)) };
	return indexed.index;
}
