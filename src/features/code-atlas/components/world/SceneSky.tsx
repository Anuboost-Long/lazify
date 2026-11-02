import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { Color, Fog } from "three";

import type { AppTheme } from "../../hooks/use-app-theme";

export const SKY = {
	dark: { background: "#07101e", fog: "#08111f" },
	light: { background: "#eef2f9", fog: "#eef2f9" },
} as const;

/** The scene's backdrop and fog follow the app's theme, which the canvas can't read from CSS. */
export function SceneSky({ theme }: Readonly<{ theme: AppTheme }>) {
	const scene = useThree((state) => state.scene);
	const invalidate = useThree((state) => state.invalidate);
	useEffect(() => {
		scene.background = new Color(SKY[theme].background);
		scene.fog = new Fog(SKY[theme].fog, 120, 270);
		invalidate();
	}, [scene, theme, invalidate]);
	return null;
}
