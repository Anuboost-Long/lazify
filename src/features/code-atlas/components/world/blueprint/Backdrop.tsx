import { Grid } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import { Float32BufferAttribute } from "three";

import type { AppTheme } from "../../../hooks/use-app-theme";
import { Three } from "../three-elements";

const FLOOR_Y = -0.65;
const STARS = 280;
const SPREAD = 150;
const HEIGHT = 46;

/** A small seeded random source, so the sky is the same on every visit. */
function seeded(seed: number) {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

/** Stars scattered through the space above the floor, as one draw each for the small and the bright ones. */
function Stars({ bright, animate }: Readonly<{ bright: boolean; animate: boolean }>) {
	const positions = useMemo(() => {
		const next = seeded(bright ? 91 : 733);
		const count = bright ? Math.round(STARS * 0.22) : STARS;
		const values: number[] = [];
		for (let at = 0; at < count; at++)
			values.push((next() - 0.5) * SPREAD, FLOOR_Y + 2 + next() * HEIGHT, (next() - 0.5) * SPREAD);
		return new Float32BufferAttribute(values, 3);
	}, [bright]);

	// Each star drifts up at its own pace and starts over from the floor when it reaches the top.
	useFrame((_, delta) => {
		if (!animate) return;
		for (let at = 0; at < positions.count; at++) {
			const y = positions.getY(at) + delta * (0.6 + (at % 5) * 0.25) * (bright ? 1.4 : 1);
			positions.setY(at, y > FLOOR_Y + 2 + HEIGHT ? FLOOR_Y + 2 : y);
		}
		positions.needsUpdate = true;
	});

	return (
		<Three.Points frustumCulled={false}>
			<Three.BufferGeometry attributes-position={positions} />
			<Three.PointsMaterial
				color={bright ? "#cfe3ff" : "#7fa6d6"}
				size={bright ? 2.6 : 1.6}
				sizeAttenuation={false}
				transparent
				opacity={bright ? 0.75 : 0.5}
				depthWrite={false}
			/>
		</Three.Points>
	);
}

/**
 * What the blueprint board floats above: the deep navy night it always had, a faint ground
 * grid and a scatter of stars that drift upward, with no buildings. Three draw calls; the
 * stars stop drifting under reduced motion.
 */
export function Backdrop({ animate, theme = "dark" }: Readonly<{ animate: boolean; theme?: AppTheme }>) {
	const light = theme === "light";
	return (
		<Three.Group>
			<Three.Mesh position={[0, FLOOR_Y - 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
				<Three.CircleGeometry args={[220, 48]} />
				<Three.MeshStandardMaterial color={light ? "#e9eef7" : "#060d19"} roughness={1} />
			</Three.Mesh>
			<Grid
				args={[300, 300]}
				position={[0, FLOOR_Y, 0]}
				cellSize={8}
				cellThickness={1}
				cellColor={light ? "#d3dcec" : "#101d30"}
				sectionSize={24}
				sectionThickness={1}
				sectionColor={light ? "#d3dcec" : "#101d30"}
				fadeDistance={160}
				fadeStrength={1}
			/>
			{light ? null : <Stars bright={false} animate={animate} />}
			{light ? null : <Stars bright animate={animate} />}
		</Three.Group>
	);
}
