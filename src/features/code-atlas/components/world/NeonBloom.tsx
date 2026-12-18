import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { HalfFloatType, Vector2, WebGLRenderTarget } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

/**
 * A soft glow around the brightest light only (signs, trims, lamps, windows), so
 * the city reads as neon at night. Labels are DOM and never bloom.
 */
export function NeonBloom() {
	const gl = useThree((state) => state.gl);
	const scene = useThree((state) => state.scene);
	const camera = useThree((state) => state.camera);
	const size = useThree((state) => state.size);

	const composer = useMemo(() => {
		// Multisampled, or every edge in the scene staircases once bloom takes over rendering.
		const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
		const effects = new EffectComposer(gl, target);
		effects.addPass(new RenderPass(scene, camera));
		// Strength, radius and threshold are kept low: the glow must never cover a label or a building's edge.
		effects.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.4, 0.4, 0.95));
		effects.addPass(new OutputPass());
		return effects;
	}, [gl, scene, camera]);

	useEffect(() => {
		composer.setPixelRatio(1);
		composer.setSize(size.width, size.height);
	}, [composer, gl, size]);

	useEffect(() => () => composer.dispose(), [composer]);

	// A positive priority hands rendering to the composer instead of R3F's own render call.
	useFrame(() => composer.render(), 1);

	return null;
}
