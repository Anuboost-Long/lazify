import { Grid } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { useMemo } from "react";
import { Float32BufferAttribute } from "three";

import { Three } from "./three-elements";

const RIM = "#1f7a96";

/** Deterministic, so the backdrop is identical on every visit. */
function backdropPoints(reach: number) {
	let seed = 4261;
	const next = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	const points: number[] = [];
	while (points.length < 700 * 3) {
		const x = (next() - 0.5) * reach * 6;
		const z = (next() - 0.5) * reach * 6;
		const y = -4 - next() * 10;
		if (Math.hypot(x, z) > reach * 0.8) points.push(x, y, z);
	}
	return new Float32BufferAttribute(points, 3);
}

/** The floating slab the whole project stands on: its edge is the edge of the repository. */
export function WorldPlatform({
	bounds,
	onGround,
}: Readonly<{ bounds: number; onGround: (event: ThreeEvent<MouseEvent>) => void }>) {
	const size = bounds * 2;
	const stars = useMemo(() => backdropPoints(bounds), [bounds]);
	const rims: [number, number, number, number][] = [
		[0, -size / 2, size, 0.08],
		[0, size / 2, size, 0.08],
		[-size / 2, 0, 0.08, size],
		[size / 2, 0, 0.08, size],
	];

	return (
		<Three.Group onClick={onGround}>
			<Three.Mesh position={[0, -1.2, 0]} receiveShadow>
				<Three.BoxGeometry args={[size, 1.4, size]} />
				<Three.MeshStandardMaterial color="#0b1828" metalness={0.4} roughness={0.85} />
			</Three.Mesh>
			<Three.Mesh position={[0, -2.4, 0]}>
				<Three.BoxGeometry args={[size - 2, 1, size - 2]} />
				<Three.MeshStandardMaterial color="#08111f" metalness={0.3} roughness={0.9} />
			</Three.Mesh>
			{rims.map(([x, z, width, depth]) => (
				<Three.Mesh key={`${x}:${z}`} position={[x, -0.5, z]}>
					<Three.BoxGeometry args={[width, 0.06, depth]} />
					<Three.MeshStandardMaterial color={RIM} emissive={RIM} emissiveIntensity={0.8} toneMapped={false} />
				</Three.Mesh>
			))}
			<Grid
				args={[size, size]}
				position={[0, -0.48, 0]}
				cellSize={1.45}
				cellThickness={0.6}
				cellColor="#132a42"
				sectionSize={5.8}
				sectionThickness={1}
				sectionColor="#1a3a5a"
				fadeDistance={500}
			/>
			<Three.Points>
				<Three.BufferGeometry attributes-position={stars} />
				<Three.PointsMaterial color="#2a5580" size={2} sizeAttenuation={false} transparent opacity={0.7} />
			</Three.Points>
		</Three.Group>
	);
}
