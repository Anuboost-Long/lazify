import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Vector2 } from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

/** The glow only brightens what is already bright: lit pads, beacons and beams, never the board. */
const THRESHOLD = 0.85;
const STRENGTH = 0.55;
const RADIUS = 0.6;
/** The bloom is computed at this fraction of the canvas, which is what keeps it cheap. */
const BLOOM_SCALE = 0.5;
/** Frames timed before judging, and the average gap between them that costs the glow its place. */
const SAMPLE = 45;
const SLOWEST_AVERAGE_MS = 48;
/** A gap this long is the window being idle or hidden, not the scene being slow. */
const IDLE_GAP_MS = 250;

/**
 * Draws the scene through a glow pass. It watches its own pace: if the frames
 * it draws keep arriving slower than the budget, it calls `onTooSlow` and the
 * scene goes back to drawing without it. Dark theme only; the parent decides.
 */
export function Bloom({ onTooSlow }: Readonly<{ onTooSlow: () => void }>) {
	const gl = useThree((state) => state.gl);
	const scene = useThree((state) => state.scene);
	const camera = useThree((state) => state.camera);
	const size = useThree((state) => state.size);
	const dpr = useThree((state) => state.viewport.dpr);
	const gaps = useRef<number[]>([]);
	const lastFrame = useRef(0);

	const composer = useMemo(() => {
		const made = new EffectComposer(gl);
		made.addPass(new RenderPass(scene, camera));
		made.addPass(new UnrealBloomPass(new Vector2(1, 1), STRENGTH, RADIUS, THRESHOLD));
		made.addPass(new OutputPass());
		return made;
	}, [gl, scene, camera]);

	useEffect(() => {
		composer.setPixelRatio(dpr);
		composer.setSize(size.width, size.height);
		const bloom = composer.passes.find((pass) => pass instanceof UnrealBloomPass);
		bloom?.setSize(size.width * dpr * BLOOM_SCALE, size.height * dpr * BLOOM_SCALE);
	}, [composer, size.width, size.height, dpr]);

	useEffect(() => () => composer.dispose(), [composer]);

	// A callback with a priority above zero takes over drawing, so the plain render stops while this is mounted.
	useFrame(() => {
		composer.render();
		const now = performance.now();
		const gap = now - lastFrame.current;
		lastFrame.current = now;
		if (gap > IDLE_GAP_MS) return;
		gaps.current.push(gap);
		if (gaps.current.length < SAMPLE) return;
		const average = gaps.current.reduce((sum, value) => sum + value, 0) / gaps.current.length;
		gaps.current = [];
		if (average > SLOWEST_AVERAGE_MS) onTooSlow();
	}, 1);

	return null;
}
