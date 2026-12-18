import type { ThreeEvent } from "@react-three/fiber";
import { useMemo } from "react";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

import { useAppTheme } from "../../hooks/use-app-theme";
import type { TowerPlacement } from "../../lib/atlas-layout";
import { SURFACE } from "./surfaces";
import { Three } from "./three-elements";

export const PLATE_TOP = 0.36;

/** One storey of lit and dark windows, tiled up the tower's height. */
function windowTexture(color: string) {
	const canvas = document.createElement("canvas");
	canvas.width = 64;
	canvas.height = 32;
	const context = canvas.getContext("2d");
	if (context) {
		context.fillStyle = "#000000";
		context.fillRect(0, 0, 64, 32);
		for (let column = 0; column < 4; column++) {
			context.fillStyle = column === 2 ? "#0b1d33" : color;
			context.fillRect(4 + column * 15, 9, 9, 13);
		}
	}
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.wrapS = RepeatWrapping;
	texture.wrapT = RepeatWrapping;
	return texture;
}

interface FileTowerProps {
	tower: TowerPlacement;
	color: string;
	selected: boolean;
	hovered: boolean;
	onPress: (event: ThreeEvent<MouseEvent>) => void;
	onOpen: (event: ThreeEvent<MouseEvent>) => void;
	onHover: (hovering: boolean) => void;
}

export function FileTower({ tower, color, selected, hovered, onPress, onOpen, onHover }: Readonly<FileTowerProps>) {
	const [x, , z] = tower.position;
	const surface = SURFACE[useAppTheme()];
	const { footprint, height } = tower;
	const windows = useMemo(() => {
		const texture = windowTexture(color);
		texture.repeat.set(1, Math.max(1, Math.round(height / 0.9)));
		return texture;
	}, [color, height]);
	const glow = selected || hovered ? 2.4 : 1.1;

	return (
		<Three.Group
			position={[x, PLATE_TOP, z]}
			onClick={onPress}
			onDoubleClick={onOpen}
			onPointerOver={(event) => {
				event.stopPropagation();
				onHover(true);
			}}
			onPointerOut={() => onHover(false)}
		>
			<Three.Mesh position={[0, 0.09, 0]} receiveShadow castShadow>
				<Three.BoxGeometry args={[footprint + 0.35, 0.18, footprint + 0.35]} />
				<Three.MeshStandardMaterial color={surface.steel} metalness={0.7} roughness={0.35} />
			</Three.Mesh>
			<Three.Mesh position={[0, 0.18 + height / 2, 0]} castShadow receiveShadow>
				<Three.BoxGeometry args={[footprint, height, footprint]} />
				<Three.MeshStandardMaterial
					color={surface.facade}
					metalness={0.45}
					roughness={0.35}
					emissive={color}
					emissiveMap={windows}
					emissiveIntensity={glow}
				/>
			</Three.Mesh>
			<Three.Mesh position={[0, 0.18 + height + 0.11, 0]} castShadow>
				<Three.BoxGeometry args={[footprint + 0.3, 0.22, footprint + 0.3]} />
				<Three.MeshStandardMaterial color={surface.roof} metalness={0.6} roughness={0.4} />
			</Three.Mesh>
			<Three.Mesh position={[0, 0.18 + height + 0.11, 0]}>
				<Three.BoxGeometry args={[footprint + 0.36, 0.07, footprint + 0.36]} />
				<Three.MeshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} toneMapped={false} />
			</Three.Mesh>
			{selected ? (
				<Three.Mesh position={[0, 7, 0]}>
					<Three.CylinderGeometry args={[footprint * 0.62, footprint * 0.62, 14, 24, 1, true]} />
					<Three.MeshBasicMaterial color={color} transparent opacity={0.1} depthWrite={false} />
				</Three.Mesh>
			) : null}
		</Three.Group>
	);
}
