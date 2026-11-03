import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { EndpointChain } from "../../lib/endpoint-chain";
import { FLOW_COLUMN_GAP, FLOW_NODE_HEIGHT, FLOW_NODE_WIDTH, flowLayout, type FlowNode } from "../../lib/flow-layout";
import { DetailSection } from "./DetailSection";
import { FLOW_TEXT_INSET, FLOW_TONES, FlowShape, LAYER_LABELS } from "./FlowShapes";

const T = translation.CodeAtlas;

const HALF_HEIGHT = FLOW_NODE_HEIGHT / 2;
const PADDING = 12;

const shortName = (name: string) => name.slice(name.lastIndexOf(".") + 1);
const ownerName = (name: string) => (name.includes(".") ? name.slice(0, name.lastIndexOf(".")) : "");

interface EndpointFlowProps {
	chain: EndpointChain;
	root: { name: string };
	onOpenSource: (path: string, line: number) => void;
}

/** The endpoint as a left-to-right flow: each function it calls and each table it reads or writes, linked in order. */
export function EndpointFlow({ chain, root, onOpenSource }: Readonly<EndpointFlowProps>) {
	const { t } = useTranslation();
	const flow = flowLayout(chain, root);
	const byId = new Map(flow.nodes.map((node) => [node.id, node]));
	const open = (node: FlowNode) => node.at && onOpenSource(node.at.path, node.at.line);

	return (
		<DetailSection title={t(T.FlowTitle)} count={flow.nodes.length - 1} empty={t(T.NoneChain)}>
			<div className="max-h-128 overflow-auto rounded-lg border border-border bg-bg">
				<div className="relative" style={{ width: flow.width + PADDING * 2, height: flow.height + PADDING * 2 }}>
					<svg
						aria-hidden
						width={flow.width + PADDING * 2}
						height={flow.height + PADDING * 2}
						className="pointer-events-none absolute left-0 top-0 text-muted"
					>
						<defs>
							<marker
								id="atlas-flow-arrow"
								viewBox="0 0 8 8"
								refX="7"
								refY="4"
								markerWidth="7"
								markerHeight="7"
								orient="auto"
							>
								<path d="M0 0 L8 4 L0 8 z" fill="currentColor" />
							</marker>
						</defs>
						{flow.edges.map((edge) => {
							const from = byId.get(edge.from);
							const to = byId.get(edge.to);
							if (!from || !to) return null;
							const x1 = PADDING + from.x + FLOW_NODE_WIDTH;
							const y1 = PADDING + from.y + HALF_HEIGHT;
							const x2 = PADDING + to.x;
							const y2 = PADDING + to.y + HALF_HEIGHT;
							const bend = FLOW_COLUMN_GAP / 2;
							const isData = edge.via === "reads" || edge.via === "writes";
							return (
								<g key={`${edge.from}->${edge.to}`} className={isData ? "text-error" : undefined}>
									<path
										d={`M${x1} ${y1} C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2 - 1} ${y2}`}
										fill="none"
										stroke="currentColor"
										strokeWidth={1.25}
										strokeDasharray={edge.confidence === "inferred" ? "4 3" : undefined}
										markerEnd="url(#atlas-flow-arrow)"
									/>
									{isData ? (
										<text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 4} textAnchor="middle" fontSize={9} fill="currentColor">
											{t(edge.via === "writes" ? T.ChainWrites : T.ChainReads)}
										</text>
									) : null}
								</g>
							);
						})}
					</svg>
					{flow.nodes.map((node) => {
						const { tone, label } = FLOW_TONES[node.layer];
						const isTable = node.layer === "table";
						return (
							<button
								key={node.id}
								type="button"
								disabled={!node.at}
								onClick={() => open(node)}
								title={node.at ? `${node.name} · ${node.at.path}:${node.at.line}` : node.name}
								style={{ left: PADDING + node.x, top: PADDING + node.y }}
								className={clsx(
									"group absolute h-11 w-52 text-left focus-visible:outline-2 focus-visible:outline-accent",
									tone,
								)}
							>
								<FlowShape layer={node.layer} inferred={node.confidence === "inferred"} />
								<span
									className={clsx(
										"absolute inset-0 flex flex-col justify-center",
										FLOW_TEXT_INSET[node.layer],
										isTable && "items-center",
									)}
								>
									{isTable ? null : (
										<span className={clsx("truncate text-[9px] font-semibold uppercase tracking-wide", label)}>
											{t(LAYER_LABELS[node.layer])}
											{ownerName(node.name) ? (
												<span className="font-normal normal-case text-muted"> · {ownerName(node.name)}</span>
											) : null}
										</span>
									)}
									<span className="max-w-full truncate font-mono text-xs text-text">
										{node.layer === "endpoint" || isTable ? node.name : shortName(node.name)}
									</span>
								</span>
							</button>
						);
					})}
				</div>
			</div>
		</DetailSection>
	);
}
