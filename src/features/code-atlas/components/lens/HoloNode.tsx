import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { AdditiveBlending, type Group } from "three";

import type { AssetKey } from "../../lib/blueprint-model";
import { Artifact } from "../world/blueprint/Artifacts";
import { TONES } from "../world/blueprint/tones";
import { Three } from "../world/three-elements";

const BASE_RADIUS = 2.1;
const FLOAT_HEIGHT = 1.15;
const BEAM_HEIGHT = 4.6;

interface HoloNodeProps {
	assetKey: AssetKey;
	position: [number, number, number];
	lit: boolean;
	animate: boolean;
	onSelect: () => void;
	onHover: (hovering: boolean) => void;
}

/** A hologram on a projector ring: the layer's model floats and turns in a faint beam of light. Its whole volume is the click target. */
export function HoloNode({ assetKey, position, lit, animate, onSelect, onHover }: Readonly<HoloNodeProps>) {
	const tone = TONES[assetKey];
	const model = useRef<Group>(null);

	useEffect(() => {
		// The beam and base are the click target; testing every edge line of the model on each pointer move makes dragging stutter.
		model.current?.traverse((part) => {
			part.raycast = () => undefined;
		});
	}, []);

	useFrame(({ clock }) => {
		const group = model.current;
		if (!group || !animate) return;
		group.rotation.y = clock.elapsedTime * 0.5;
		group.position.y = FLOAT_HEIGHT + Math.sin(clock.elapsedTime * 1.4 + position[0]) * 0.12;
	});

	return (
		<Three.Group
			position={position}
			onClick={(event: ThreeEvent<MouseEvent>) => {
				event.stopPropagation();
				if (event.delta > 5) return;
				onSelect();
			}}
			onPointerOver={(event: ThreeEvent<PointerEvent>) => {
				event.stopPropagation();
				onHover(true);
			}}
			onPointerOut={() => onHover(false)}
		>
			<Three.Mesh position={[0, BEAM_HEIGHT / 2, 0]}>
				<Three.CylinderGeometry args={[BASE_RADIUS * 0.8, BASE_RADIUS, BEAM_HEIGHT, 28, 1, true]} />
				<Three.MeshBasicMaterial
					color={tone}
					transparent
					opacity={lit ? 0.2 : 0.075}
					blending={AdditiveBlending}
					depthWrite={false}
					side={2}
				/>
			</Three.Mesh>
			<Three.Mesh position={[0, 0.03, 0]}>
				<Three.CylinderGeometry args={[BASE_RADIUS, BASE_RADIUS, 0.06, 40]} />
				<Three.MeshBasicMaterial
					color={tone}
					transparent
					opacity={lit ? 0.5 : 0.22}
					blending={AdditiveBlending}
					depthWrite={false}
				/>
			</Three.Mesh>
			{[BASE_RADIUS, BASE_RADIUS * 0.62].map((radius) => (
				<Three.Mesh key={radius} position={[0, 0.07, 0]} rotation={[Math.PI / 2, 0, 0]}>
					<Three.TorusGeometry args={[radius, 0.035, 8, 64]} />
					<Three.MeshBasicMaterial color={tone} toneMapped={false} />
				</Three.Mesh>
			))}
			<Three.Group ref={model} position={[0, FLOAT_HEIGHT, 0]} scale={0.95}>
				<Artifact assetKey={assetKey} lit />
			</Three.Group>
		</Three.Group>
	);
}
