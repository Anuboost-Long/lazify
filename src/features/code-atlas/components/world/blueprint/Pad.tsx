import type { ThreeEvent } from "@react-three/fiber";
import type { ReactNode } from "react";

import type { AppTheme } from "../../../hooks/use-app-theme";
import type { AssetKey } from "../../../lib/blueprint-model";
import { Three } from "../three-elements";
import { blend, TONES } from "./tones";

export const PAD_SIZE = 4.2;
/** Artifacts are modelled at about three units; on their pad they fill it. */
const ARTIFACT_SCALE = 1.35;
const EDGE = 0.07;
const IDLE_EDGE = "#56648a";
const PLATE = { dark: "#1e2942", light: "#e8eef9" } as const;
/** Further than this between press and release is a pan, not a click. */
const CLICK_SLOP = 5;

interface PadProps {
	/** What stands on the pad; its colour tints the edge and plate. */
	assetKey: AssetKey;
	theme?: AppTheme;
	position: [number, number, number];
	lit: boolean;
	onSelect: () => void;
	onOpen: () => void;
	onHover: (hovering: boolean) => void;
	children: ReactNode;
}

/** The platform an artifact stands on, which is also its click target. Idle edges are quiet; a lit one takes the accent. */
export function Pad({
	assetKey,
	theme = "dark",
	position,
	lit,
	onSelect,
	onOpen,
	onHover,
	children,
}: Readonly<PadProps>) {
	const tone = TONES[assetKey];
	const color = lit ? tone : blend(IDLE_EDGE, tone, 0.6);
	const bars: [number, number, number, number][] = [
		[0, -PAD_SIZE / 2, PAD_SIZE, EDGE],
		[0, PAD_SIZE / 2, PAD_SIZE, EDGE],
		[-PAD_SIZE / 2, 0, EDGE, PAD_SIZE],
		[PAD_SIZE / 2, 0, EDGE, PAD_SIZE],
	];
	return (
		<Three.Group
			position={position}
			onClick={(event: ThreeEvent<MouseEvent>) => {
				event.stopPropagation();
				if (event.delta > CLICK_SLOP) return;
				onSelect();
			}}
			onDoubleClick={(event: ThreeEvent<MouseEvent>) => {
				event.stopPropagation();
				onOpen();
			}}
			onPointerOver={(event: ThreeEvent<PointerEvent>) => {
				event.stopPropagation();
				onHover(true);
			}}
			onPointerOut={() => onHover(false)}
		>
			<Three.Mesh position={[0, 0.12, 0]}>
				<Three.BoxGeometry args={[PAD_SIZE, 0.24, PAD_SIZE]} />
				<Three.MeshStandardMaterial
					color={blend(PLATE[theme], tone, theme === "light" ? 0.22 : 0.16)}
					metalness={0.3}
					roughness={0.7}
				/>
			</Three.Mesh>
			<Three.Group position={[0, 0.25, 0]}>
				{bars.map(([x, z, width, depth]) => (
					<Three.Mesh key={`${x}:${z}`} position={[x, 0, z]}>
						<Three.BoxGeometry args={[width, EDGE, depth]} />
						<Three.MeshStandardMaterial
							color={color}
							emissive={lit ? color : "#000000"}
							emissiveIntensity={lit ? 1.4 : 0}
							toneMapped={false}
						/>
					</Three.Mesh>
				))}
			</Three.Group>
			<Three.Group position={[0, 0.24, 0]} scale={[ARTIFACT_SCALE, ARTIFACT_SCALE, ARTIFACT_SCALE]}>
				{children}
			</Three.Group>
		</Three.Group>
	);
}
