import { useLayoutEffect, useMemo, useRef } from "react";
import { Color, Object3D, type InstancedMesh } from "three";

import type { AppTheme } from "../../../hooks/use-app-theme";
import { Three } from "../three-elements";
import { TONES } from "./tones";

/** Survey stakes along the edge of the board: where a drafting sheet would carry its registration marks. */
const STAKES: [number, number][] = [
	[-18, -16],
	[-6, -16.4],
	[6, -16.4],
	[18, -16],
	[-18.6, 0],
	[18.6, 0],
	[-18, 16],
	[-6, 16.4],
	[6, 16.4],
	[18, 16],
];
const POST = { width: 0.22, height: 1.1 };
const CAP = { size: 0.36, height: 0.18 };

/**
 * A few posts with a lit cap around the board's edge, two draw calls in all. The caps
 * are what the glow pass picks up; in the light theme they stay plain.
 */
export function BoardProps({ theme }: Readonly<{ theme: AppTheme }>) {
	const posts = useRef<InstancedMesh>(null);
	const caps = useRef<InstancedMesh>(null);
	const light = theme === "light";
	const capColor = useMemo(() => new Color(TONES.gateway), []);

	useLayoutEffect(() => {
		const place = new Object3D();
		STAKES.forEach(([x, z], at) => {
			place.position.set(x, POST.height / 2, z);
			place.updateMatrix();
			posts.current?.setMatrixAt(at, place.matrix);
			place.position.set(x, POST.height + CAP.height / 2, z);
			place.updateMatrix();
			caps.current?.setMatrixAt(at, place.matrix);
		});
		for (const mesh of [posts.current, caps.current]) if (mesh) mesh.instanceMatrix.needsUpdate = true;
	}, []);

	return (
		<Three.Group>
			<Three.InstancedMesh ref={posts} args={[undefined, undefined, STAKES.length]} raycast={() => null} castShadow>
				<Three.BoxGeometry args={[POST.width, POST.height, POST.width]} />
				<Three.MeshStandardMaterial color={light ? "#9aa9c4" : "#1c2a47"} metalness={0.4} roughness={0.6} />
			</Three.InstancedMesh>
			<Three.InstancedMesh ref={caps} args={[undefined, undefined, STAKES.length]} raycast={() => null}>
				<Three.BoxGeometry args={[CAP.size, CAP.height, CAP.size]} />
				<Three.MeshBasicMaterial color={light ? "#5b7396" : capColor} toneMapped={false} />
			</Three.InstancedMesh>
		</Three.Group>
	);
}
