import { QuadraticBezierLine } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { QuadraticBezierCurve3, Vector3, type Mesh } from "three";

import type { AtlasLink, JourneyStep } from "../../lib/atlas-graph";
import type { Vec3, WorldLayout } from "../../lib/atlas-layout";
import { Three } from "./three-elements";

/** Journey arcs fly above the tallest model, so a waypoint is never buried in a building. */
const WAYPOINT_HEIGHT = 10;

const arcMid = (start: Vec3, end: Vec3, lift: number): Vec3 => [
	(start[0] + end[0]) / 2,
	Math.max(start[1], end[1]) + lift,
	(start[2] + end[2]) / 2,
];

interface DistrictRoadsProps {
	links: AtlasLink[];
	layout: WorldLayout;
	/** Links touching this district light up; the rest stay as faint roads. */
	focusId: string | null;
	showAll: boolean;
	colorOf: (districtId: string) => string;
}

export function DistrictRoads({ links, layout, focusId, showAll, colorOf }: Readonly<DistrictRoadsProps>) {
	return (
		<>
			{links.map((link) => {
				const from = layout.districts.get(link.from);
				const to = layout.districts.get(link.to);
				if (!from || !to) return null;
				const focused = showAll || link.from === focusId || link.to === focusId;
				// Unfocused links aren't drawn: on a real project they'd net the whole platform.
				if (!focused) return null;
				const start: Vec3 = [from[0], 0.6, from[2]];
				const end: Vec3 = [to[0], 0.6, to[2]];
				return (
					<QuadraticBezierLine
						key={`${link.from}->${link.to}`}
						start={start}
						end={end}
						mid={arcMid(start, end, focused ? 4.5 : 0)}
						color={focused ? colorOf(link.from) : "#24486a"}
						lineWidth={focused ? 2.6 : 1.4}
						dashed={link.confidence === "inferred"}
						dashSize={0.6}
						gapSize={0.45}
						transparent
						opacity={focused ? 0.95 : 0.55}
					/>
				);
			})}
		</>
	);
}

function Signal({ start, mid, end, color }: Readonly<{ start: Vec3; mid: Vec3; end: Vec3; color: string }>) {
	const mesh = useRef<Mesh>(null);
	const point = useMemo(() => new Vector3(), []);
	const curve = useMemo(
		() => new QuadraticBezierCurve3(new Vector3(...start), new Vector3(...mid), new Vector3(...end)),
		[start, mid, end],
	);
	useFrame(({ clock, invalidate }) => {
		if (!mesh.current) return;
		curve.getPoint((clock.elapsedTime * 0.45) % 1, point);
		mesh.current.position.copy(point);
		invalidate();
	});
	return (
		<Three.Mesh ref={mesh}>
			<Three.SphereGeometry args={[0.22, 16, 16]} />
			<Three.MeshBasicMaterial color={color} toneMapped={false} />
		</Three.Mesh>
	);
}

export interface JourneyHop {
	step: JourneyStep;
	at: number;
	start: Vec3;
	mid: Vec3;
	end: Vec3;
	/** Where the step's numbered badge sits; steps leaving the same file fan out instead of stacking. */
	badge: Vec3;
}

export function journeyHops(
	steps: JourneyStep[],
	positionOf: (nodeId: string) => Vec3 | undefined,
	shown: (step: JourneyStep) => boolean,
): JourneyHop[] {
	const sharing = new Map<string, number>();
	return steps.flatMap((step, at) => {
		if (!shown(step)) return [];
		const from = positionOf(step.from.id);
		const to = positionOf(step.to.id);
		if (!from || !to) return [];
		const start: Vec3 = [from[0], WAYPOINT_HEIGHT, from[2]];
		const end: Vec3 = [to[0], WAYPOINT_HEIGHT, to[2]];
		const slot = sharing.get(step.from.id) ?? 0;
		sharing.set(step.from.id, slot + 1);
		const badge: Vec3 = [start[0] + slot * 1.1, start[1] + slot * 0.6, start[2]];
		return [{ step, at, start, end, badge, mid: arcMid(start, end, 2.5) }];
	});
}

/** The hops a request takes, drawn over the files it passes; inferred hops stay dashed. */
export function JourneyPath({
	hops,
	active,
	animate,
}: Readonly<{ hops: JourneyHop[]; active: number; animate: boolean }>) {
	return (
		<>
			{hops.map(({ step, at, start, end, mid }) => {
				const current = at === active;
				const inferred = step.edge.confidence === "inferred";
				const color = inferred ? "#94a3b8" : "#5eead4";
				return (
					<Three.Group key={step.edge.id}>
						<QuadraticBezierLine
							start={start}
							end={end}
							mid={mid}
							color={current ? "#f0abfc" : color}
							lineWidth={current ? 4 : 2.4}
							dashed={inferred}
							dashSize={0.5}
							gapSize={0.4}
						/>
						{current && animate && !inferred ? <Signal start={start} mid={mid} end={end} color="#f0abfc" /> : null}
					</Three.Group>
				);
			})}
		</>
	);
}
