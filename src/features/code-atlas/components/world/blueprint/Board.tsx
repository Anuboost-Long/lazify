import { Grid } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";

import type { AppTheme } from "../../../hooks/use-app-theme";
import { Three } from "../three-elements";
import { drawBoardPattern } from "./board-pattern";

const PALETTE = {
	dark: { plate: "#0e1730", section: "#24365e" },
	light: { plate: "#dde5f2", section: "#aebdd8" },
} as const;
const SIZE = { width: 38, depth: 34 };

/** The sheet's pattern as a texture, redrawn when the theme changes. */
function usePattern(theme: AppTheme) {
	const texture = useMemo(() => {
		const canvas = document.createElement("canvas");
		drawBoardPattern(canvas, theme, SIZE);
		const made = new CanvasTexture(canvas);
		made.colorSpace = SRGBColorSpace;
		made.anisotropy = 8;
		return made;
	}, [theme]);
	useEffect(() => () => texture.dispose(), [texture]);
	return texture;
}

/** The drafting surface every blueprint scope stands on: a plate printed like a drafting sheet, with section lines over it. */
export function Board({
	onGround,
	theme = "dark",
}: Readonly<{ onGround: (event: ThreeEvent<MouseEvent>) => void; theme?: AppTheme }>) {
	const colors = PALETTE[theme];
	const pattern = usePattern(theme);
	return (
		<Three.Group>
			<Three.Mesh position={[0, -0.3, 0]} onClick={onGround}>
				<Three.BoxGeometry args={[SIZE.width, 0.6, SIZE.depth]} />
				<Three.MeshStandardMaterial color={colors.plate} metalness={0.1} roughness={1} />
			</Three.Mesh>
			<Three.Mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
				<Three.PlaneGeometry args={[SIZE.width, SIZE.depth]} />
				<Three.MeshBasicMaterial map={pattern} toneMapped={false} />
			</Three.Mesh>
			<Grid
				args={[SIZE.width, SIZE.depth]}
				position={[0, 0.01, 0]}
				cellSize={1}
				cellThickness={0}
				sectionSize={4}
				sectionThickness={0.8}
				sectionColor={colors.section}
				fadeDistance={80}
			/>
			<Three.PointLight color="#cfe0ff" intensity={3} distance={70} decay={1.5} position={[10, 14, 10]} />
		</Three.Group>
	);
}
