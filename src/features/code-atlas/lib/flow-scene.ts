import type { Vec3 } from "./atlas-layout";
import type { AssetKey } from "./blueprint-model";
import {
	FLOW_COLUMN_GAP,
	FLOW_NODE_HEIGHT,
	FLOW_NODE_WIDTH,
	FLOW_ROW_GAP,
	type Flow,
	type FlowLayer,
	type FlowNode,
} from "./flow-layout";

/** The blueprint-kit artifact that stands for each layer of a flow. */
export const FLOW_ASSETS: Record<FlowLayer, AssetKey> = {
	screen: "output",
	component: "component",
	request: "hooks",
	endpoint: "gateway",
	controller: "constants",
	service: "service",
	repository: "data",
	helper: "effects",
	function: "function",
	table: "state",
};

/** World units between neighbouring pads: a pad is 4.2 across, so the rest is the gap links run through. */
export const COLUMN_STEP = 8.5;
export const ROW_STEP = 6.4;
/** A link ends this far from a pad's centre, at its edge, so arrows meet the pad and not what stands on it. */
export const PAD_REACH = 2.2;

export interface FlowPad {
	node: FlowNode;
	position: Vec3;
}

export interface FlowLink {
	key: string;
	from: Vec3;
	to: Vec3;
	data: boolean;
	inferred: boolean;
}

export interface FlowScene {
	pads: FlowPad[];
	links: FlowLink[];
	/** World units the camera should fit across the shorter side of the view. */
	span: number;
	/** How far the camera may pan from the centre: the whole flow and room past it, so a drag never stops against an edge. */
	bounds: number;
}

/**
 * Stands the flat flow layout on the ground: columns run along x, rows along z, and the
 * whole chart is centred on the origin. Pure; the 2D chart and this scene share one layout.
 */
export function flowScene(flow: Flow): FlowScene {
	const columnOf = (node: FlowNode) => node.x / (FLOW_NODE_WIDTH + FLOW_COLUMN_GAP);
	const rowOf = (node: FlowNode) => node.y / (FLOW_NODE_HEIGHT + FLOW_ROW_GAP);
	const columns = Math.max(0, ...flow.nodes.map(columnOf));
	const rows = Math.max(0, ...flow.nodes.map(rowOf));

	const pads = flow.nodes.map((node): FlowPad => {
		const position: Vec3 = [(columnOf(node) - columns / 2) * COLUMN_STEP, 0, (rowOf(node) - rows / 2) * ROW_STEP];
		return { node, position };
	});
	const at = new Map(pads.map((pad) => [pad.node.id, pad.position]));
	const links = flow.edges.flatMap((edge): FlowLink[] => {
		const from = at.get(edge.from);
		const to = at.get(edge.to);
		if (!from || !to) return [];
		return [
			{
				key: `${edge.from}->${edge.to}`,
				from,
				to,
				data: edge.via === "reads" || edge.via === "writes",
				inferred: edge.confidence === "inferred",
			},
		];
	});

	const width = columns * COLUMN_STEP + 8;
	const depth = rows * ROW_STEP + 8;
	return { pads, links, span: Math.max(width * 0.6, depth * 1.1, 16), bounds: Math.max(width, depth) + 24 };
}
