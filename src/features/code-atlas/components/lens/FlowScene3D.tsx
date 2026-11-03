import { Grid, QuadraticBezierLine } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import type { Mesh } from "three";

import { translation } from "@/i18n/translation";

import { useReducedMotion } from "../../hooks/use-reduced-motion";
import type { CameraCommand } from "../../lib/atlas-navigation";
import type { Flow, FlowLayer } from "../../lib/flow-layout";
import { FLOW_ASSETS, PAD_REACH, flowScene, type FlowLink } from "../../lib/flow-scene";
import { Bloom } from "../world/Bloom";
import { TONES } from "../world/blueprint/tones";
import { CameraRig } from "../world/CameraRig";
import { LabelProjector, registerLabel } from "../world/SceneLabels";
import { SceneSky } from "../world/SceneSky";
import { Three } from "../world/three-elements";
import { BLOCK_LABELS, BLOCK_TONES } from "./block-style";
import { LAYER_LABELS } from "./FlowShapes";
import { HoloNode } from "./HoloNode";

const T = translation.CodeAtlas;

const LABEL_HEIGHT = 5.6;
const LINK_HEIGHT = 1.3;
const GLASS = "border border-cyan-200/20 bg-slate-950/60 text-slate-100 backdrop-blur-md";

type Point = [number, number, number];

const ignoreViewport = () => undefined;

const endpointsOf = ({ from, to }: FlowLink): { start: Point; end: Point; mid: Point } => {
	const start: Point = [from[0] + PAD_REACH, LINK_HEIGHT, from[2]];
	const end: Point = [to[0] - PAD_REACH, LINK_HEIGHT, to[2]];
	return { start, end, mid: [(start[0] + end[0]) / 2, 2.4, (start[2] + end[2]) / 2] };
};

/** A spark of light running along a link, so the direction of the call reads without arrowheads. */
function Pulse({ link, color, offset }: Readonly<{ link: FlowLink; color: string; offset: number }>) {
	const mesh = useRef<Mesh>(null);
	const { start, end, mid } = endpointsOf(link);
	useFrame(({ clock }) => {
		const at = (clock.elapsedTime * 0.35 + offset) % 1;
		const [a, b] = [(1 - at) ** 2, 2 * (1 - at) * at];
		const c = at ** 2;
		mesh.current?.position.set(
			a * start[0] + b * mid[0] + c * end[0],
			a * start[1] + b * mid[1] + c * end[1],
			a * start[2] + b * mid[2] + c * end[2],
		);
	});
	return (
		<Three.Mesh ref={mesh}>
			<Three.SphereGeometry args={[0.16, 10, 10]} />
			<Three.MeshBasicMaterial color={color} toneMapped={false} />
		</Three.Mesh>
	);
}

const Beam = memo(function Beam({
	link,
	lit,
	animate,
	offset,
}: Readonly<{ link: FlowLink; lit: boolean; animate: boolean; offset: number }>) {
	const { start, end, mid } = useMemo(() => endpointsOf(link), [link]);
	const color = link.data ? TONES.data : TONES.gateway;
	return (
		<>
			<QuadraticBezierLine
				start={start}
				end={end}
				mid={mid}
				color={color}
				dashed={link.inferred}
				dashSize={0.5}
				gapSize={0.35}
				lineWidth={lit ? 3 : 1.6}
				transparent
				opacity={lit ? 1 : 0.75}
				toneMapped={false}
			/>
			{animate ? <Pulse link={link} color={color} offset={offset} /> : null}
		</>
	);
});

interface FlowScene3DProps {
	flow: Flow;
	onOpenSource: (path: string, line: number) => void;
}

/**
 * The flow as a hologram that fills its container: every node a projected model over a light grid, links
 * carrying pulses between them. Names and details appear only for what the pointer is on.
 */
export function FlowScene3D({ flow, onOpenSource }: Readonly<FlowScene3DProps>) {
	const { t } = useTranslation();
	const reducedMotion = useReducedMotion();
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [bloom, setBloom] = useState(true);
	const [labelElements] = useState(() => new Map<string, HTMLElement>());
	const scene = useMemo(() => flowScene(flow), [flow]);
	const camera = useMemo<CameraCommand>(
		() => ({ nonce: 0, kind: "fly", target: [0, 0.6, 0], span: scene.span }),
		[scene.span],
	);
	const hovered = scene.pads.find((pad) => pad.node.id === hoveredId) ?? null;
	const anchors = hovered
		? [{ id: "hover", position: [hovered.position[0], LABEL_HEIGHT, hovered.position[2]] as Point }]
		: [];
	const sceneKey = scene.pads.map((pad) => pad.node.id).join("|");
	const layers = [...new Set(scene.pads.map((pad) => pad.node.layer))];
	const jobs = [...new Set(scene.pads.flatMap((pad) => pad.node.blocks.map((block) => block.kind)))];

	const open = (id: string) => {
		const at = scene.pads.find((pad) => pad.node.id === id)?.node.at;
		if (at) onOpenSource(at.path, at.line);
	};
	const linkLit = (link: FlowLink) => hoveredId !== null && link.key.split("->").includes(hoveredId);

	return (
		<div className="relative h-full w-full overflow-hidden bg-[#03070f]">
			<Canvas
				dpr={[1, 1.5]}
				frameloop={reducedMotion ? "demand" : "always"}
				gl={{ antialias: true, powerPreference: "high-performance" }}
			>
				<CameraRig
					command={camera}
					scene={sceneKey}
					bounds={scene.bounds}
					reducedMotion={reducedMotion}
					lowAngle={false}
					fitOnResize
					onViewport={ignoreViewport}
				/>
				<SceneSky theme="dark" />
				<Three.AmbientLight color="#5aa9c8" intensity={0.9} />
				<Three.DirectionalLight color="#bfe9ff" intensity={2.4} position={[-18, 40, 26]} />
				<Grid
					position={[0, -0.01, 0]}
					args={[80, 80]}
					cellSize={1.6}
					cellThickness={0.6}
					cellColor="#0b4a5e"
					sectionSize={6.4}
					sectionThickness={1.2}
					sectionColor="#1fb7d6"
					fadeDistance={90}
					fadeStrength={1.6}
					infiniteGrid
				/>
				{bloom ? <Bloom onTooSlow={() => setBloom(false)} /> : null}

				{scene.links.map((link, at) => (
					<Beam key={link.key} link={link} lit={linkLit(link)} animate={!reducedMotion} offset={(at * 0.37) % 1} />
				))}
				{scene.pads.map(({ node, position }) => (
					<HoloNode
						key={node.id}
						assetKey={FLOW_ASSETS[node.layer]}
						position={position}
						lit={hoveredId === node.id}
						blocks={node.blocks}
						animate={!reducedMotion}
						onSelect={() => open(node.id)}
						onHover={(hovering) => setHoveredId(hovering ? node.id : null)}
					/>
				))}
				<LabelProjector anchors={anchors} elements={labelElements} />
			</Canvas>

			{hovered ? (
				<div
					ref={registerLabel(labelElements, "hover")}
					style={{ visibility: "hidden", "--label": TONES[FLOW_ASSETS[hovered.node.layer]] } as CSSProperties}
					className={`${GLASS} pointer-events-none absolute left-0 top-0 max-w-80 -translate-y-full rounded-lg border-(--label)/60 px-3 py-2 shadow-[0_0_24px_-6px_var(--label)]`}
				>
					<p className="text-[10px] font-semibold uppercase tracking-widest text-(--label)">
						{t(LAYER_LABELS[hovered.node.layer])}
					</p>
					<p className="break-all font-mono text-sm font-semibold">{hovered.node.name}</p>
					{hovered.node.at ? (
						<p className="mt-1 break-all font-mono text-[11px] text-slate-300">
							{hovered.node.at.path}:{hovered.node.at.line}
						</p>
					) : null}
					{hovered.node.blocks.length > 0 ? (
						<div className="mt-2 border-t border-cyan-200/15 pt-2">
							<p className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
								{t(T.BlockTitle)}
							</p>
							<ol className="space-y-0.5 text-[11px]">
								{hovered.node.blocks.map((block) => (
									<li key={`${block.kind}-${block.startLine}`} className="flex items-baseline gap-2">
										<span
											aria-hidden
											className="h-2 w-2 shrink-0 rounded-sm"
											style={{
												backgroundColor: BLOCK_TONES[block.kind],
												opacity: block.confidence === "verified" ? 1 : 0.5,
											}}
										/>
										<span>
											{t(BLOCK_LABELS[block.kind])}
											{block.subject ? ` ${block.subject}` : ""}
											{block.confidence === "inferred" ? " ?" : ""}
										</span>
										<span className="ml-auto font-mono text-slate-400">
											{block.startLine === block.endLine ? block.startLine : `${block.startLine}–${block.endLine}`}
										</span>
									</li>
								))}
							</ol>
						</div>
					) : null}
					{hovered.node.confidence === "inferred" ? (
						<p className="mt-1 text-[11px] text-amber-200">{t(T.Inferred)}</p>
					) : null}
					{hovered.node.at ? <p className="mt-1 text-[10px] text-slate-400">{t(T.OpenSource)}</p> : null}
				</div>
			) : null}

			<ul className="sr-only">
				{scene.pads.map(({ node }) => (
					<li key={node.id}>
						<button
							type="button"
							onClick={() => open(node.id)}
							onFocus={() => setHoveredId(node.id)}
							onBlur={() => setHoveredId(null)}
						>
							{t(LAYER_LABELS[node.layer])}: {node.name}
						</button>
					</li>
				))}
			</ul>

			<ul
				className={`${GLASS} pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-3 rounded-lg px-3 py-1.5 text-[11px]`}
			>
				{layers.map((layer: FlowLayer) => (
					<li key={layer} className="flex items-center gap-1.5">
						<span
							aria-hidden
							className="h-2 w-2 rounded-full shadow-[0_0_8px_var(--dot)]"
							style={
								{ backgroundColor: TONES[FLOW_ASSETS[layer]], "--dot": TONES[FLOW_ASSETS[layer]] } as CSSProperties
							}
						/>
						{t(LAYER_LABELS[layer])}
					</li>
				))}
				{jobs.map((kind) => (
					<li key={kind} className="flex items-center gap-1.5 text-slate-300">
						<span aria-hidden className="h-2 w-3 rounded-sm" style={{ backgroundColor: BLOCK_TONES[kind] }} />
						{t(BLOCK_LABELS[kind])}
					</li>
				))}
			</ul>
		</div>
	);
}
