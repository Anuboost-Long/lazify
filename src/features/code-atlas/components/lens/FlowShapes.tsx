import { translation } from "@/i18n/translation";

import { FLOW_NODE_HEIGHT, FLOW_NODE_WIDTH, type FlowLayer } from "../../lib/flow-layout";

const T = translation.CodeAtlas;

export const LAYER_LABELS: Record<FlowLayer, string> = {
	screen: T.FlowScreen,
	component: T.FlowComponent,
	request: T.FlowRequest,
	endpoint: T.FlowEndpoint,
	controller: T.FlowController,
	service: T.FlowService,
	repository: T.FlowRepository,
	helper: T.FlowHelper,
	function: T.FlowFunction,
	table: T.FlowTable,
};

const W = FLOW_NODE_WIDTH;
const H = FLOW_NODE_HEIGHT;
const RY = 7;

/** Colour of each layer's asset: `tone` colours the outline, `fill` the body, `label` the caption. */
export const FLOW_TONES: Record<FlowLayer, { tone: string; fill: string; label: string }> = {
	screen: { tone: "text-accent", fill: "fill-accent/10", label: "text-accent" },
	component: { tone: "text-violet-400", fill: "fill-violet-400/10", label: "text-violet-400" },
	request: { tone: "text-warning", fill: "fill-warning/10", label: "text-warning" },
	endpoint: { tone: "text-accent", fill: "fill-accent/10", label: "text-accent" },
	controller: { tone: "text-muted", fill: "fill-soft", label: "text-muted" },
	service: { tone: "text-success", fill: "fill-success/10", label: "text-success" },
	repository: { tone: "text-accent/60", fill: "fill-accent/5", label: "text-accent" },
	helper: { tone: "text-muted", fill: "fill-text/5", label: "text-muted" },
	function: { tone: "text-warning", fill: "fill-warning/5", label: "text-warning" },
	table: { tone: "text-error", fill: "fill-error/10", label: "text-error" },
};

/** Where the name sits inside each asset, clear of its corners, badges and bands. */
export const FLOW_TEXT_INSET: Record<FlowLayer, string> = {
	screen: "px-4 pt-2",
	component: "pl-6 pr-4",
	request: "pl-4 pr-6",
	endpoint: "pl-4 pr-6",
	controller: "px-4 pt-1.5",
	service: "pl-5 pr-7",
	repository: "px-5",
	helper: "px-6",
	function: "pl-12 pr-4",
	table: "px-4 pt-2",
};

const OUTLINE = 1.25;

function Body({ layer }: Readonly<{ layer: FlowLayer }>) {
	const fill = FLOW_TONES[layer].fill;
	switch (layer) {
		case "screen":
			return (
				<>
					<rect x={1} y={1} width={W - 2} height={H - 2} rx={6} className={fill} />
					<path d={`M1 9 H${W - 1}`} fill="none" strokeWidth={1} opacity={0.5} />
					<circle cx={9} cy={5} r={1.2} fill="currentColor" stroke="none" />
					<circle cx={15} cy={5} r={1.2} fill="currentColor" stroke="none" />
				</>
			);
		case "component":
			return (
				<>
					<rect x={9} y={1} width={W - 10} height={H - 8} rx={4} className={fill} />
					<rect x={1} y={7} width={W - 10} height={H - 8} rx={4} className={fill} />
				</>
			);
		case "request":
			return <path d={`M1 1 H${W - 18} L${W - 1} ${H / 2} L${W - 18} ${H - 1} H1 L12 ${H / 2} Z`} className={fill} />;
		case "endpoint":
			return <path d={`M1 1 H${W - 18} L${W - 1} ${H / 2} L${W - 18} ${H - 1} H1 Z`} className={fill} />;
		case "controller":
			return (
				<path
					d={`M1 9 H${W / 2 - 34} L${W / 2 - 26} 1 H${W / 2 + 26} L${W / 2 + 34} 9 H${W - 1} V${H - 1} H1 Z`}
					className={fill}
				/>
			);
		case "service":
			return <path d={`M12 1 H${W - 1} V${H - 12} L${W - 12} ${H - 1} H1 V12 Z`} className={fill} />;
		case "repository":
			return (
				<>
					<rect x={1} y={1} width={W - 2} height={H - 2} rx={4} className={fill} />
					<path d={`M1 9 H${W - 1} M1 ${H - 9} H${W - 1}`} fill="none" strokeWidth={1} opacity={0.5} />
					<circle cx={9} cy={5} r={1.2} fill="currentColor" stroke="none" />
					<circle cx={9} cy={H - 5} r={1.2} fill="currentColor" stroke="none" />
				</>
			);
		case "helper":
			return <path d={`M12 1 H${W - 12} L${W - 1} ${H / 2} L${W - 12} ${H - 1} H12 L1 ${H / 2} Z`} className={fill} />;
		case "function":
			return (
				<>
					<rect x={1} y={1} width={W - 2} height={H - 2} rx={H / 2 - 1} className={fill} />
					<circle cx={H / 2 + 1} cy={H / 2} r={H / 2 - 9} className="fill-warning/20" />
					<text
						x={H / 2 + 1}
						y={H / 2 + 5}
						textAnchor="middle"
						fontSize={14}
						fontStyle="italic"
						fontFamily="serif"
						fill="currentColor"
						stroke="none"
					>
						ƒ
					</text>
				</>
			);
		case "table": {
			const bottom = H - RY;
			return (
				<>
					<path
						d={`M1 ${RY} A${W / 2 - 1} ${RY} 0 0 1 ${W - 1} ${RY} V${bottom} A${W / 2 - 1} ${RY} 0 0 1 1 ${bottom} Z`}
						className={fill}
					/>
					<ellipse cx={W / 2} cy={RY} rx={W / 2 - 1} ry={RY} className="fill-error/25" />
					<path
						d={`M1 ${RY + 10} A${W / 2 - 1} ${RY} 0 0 0 ${W - 1} ${RY + 10}`}
						fill="none"
						strokeWidth={1}
						opacity={0.45}
					/>
				</>
			);
		}
	}
}

/** The drawn asset behind a flow node: a gateway, switchboard, plant, rack, nut, function badge or database drum. */
export function FlowShape({ layer, inferred }: Readonly<{ layer: FlowLayer; inferred: boolean }>) {
	return (
		<svg
			aria-hidden
			width={W}
			height={H}
			strokeWidth={OUTLINE}
			strokeLinejoin="round"
			strokeDasharray={inferred ? "4 3" : undefined}
			className="pointer-events-none absolute left-0 top-0 stroke-current group-enabled:group-hover:text-accent"
		>
			<Body layer={layer} />
		</svg>
	);
}
