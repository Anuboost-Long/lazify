import { useProgress } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect } from "react";

/** Ambient motion (traffic, beacons, motes) never needs more than this; input still redraws at once. */
const AMBIENT_FPS = 30;

/**
 * Keeps the scene cheap: ambient animation redraws at a fixed low rate instead of
 * the display's, nothing redraws while the window is hidden, and shadows are
 * recomputed only when the scene changes or a model finishes loading.
 */
export function RenderBudget({ animate, sceneKey }: Readonly<{ animate: boolean; sceneKey: string }>) {
	const gl = useThree((state) => state.gl);
	const invalidate = useThree((state) => state.invalidate);
	const loading = useProgress((state) => state.active);

	useEffect(() => {
		if (!animate) return;
		const tick = setInterval(() => {
			if (document.visibilityState === "visible") invalidate();
		}, 1000 / AMBIENT_FPS);
		return () => clearInterval(tick);
	}, [animate, invalidate]);

	useEffect(() => {
		gl.shadowMap.autoUpdate = false;
		gl.shadowMap.needsUpdate = true;
		invalidate();
	}, [gl, sceneKey, loading, invalidate]);

	return null;
}
