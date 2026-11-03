import { MapControls, OrthographicCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useRef, type ComponentRef } from "react";
import { Vector3, type OrthographicCamera as OrthographicCameraImpl } from "three";

import type { CameraCommand } from "../../lib/atlas-navigation";

/** The fixed isometric angle the world opens at; users may tilt and turn within limits. */
const ISOMETRIC_OFFSET = new Vector3(1, 1.15, 1).normalize().multiplyScalar(90);
/** A tower is seen from lower down, so its floors read as storeys rather than slabs. */
const BUILDING_OFFSET = new Vector3(1, 0.72, 1).normalize().multiplyScalar(90);

export interface CameraViewport {
	x: number;
	z: number;
	span: number;
}

interface CameraRigProps {
	command: CameraCommand;
	/** Which scene is showing: "world" or a district's id. Switching scenes zooms instead of gliding. */
	scene: string;
	/** Half the platform's width: the target can't pan past its edge. */
	bounds: number;
	reducedMotion: boolean;
	/** Looks at the target from a lower angle, for an open building. */
	lowAngle: boolean;
	/** Frames the target again when the view is resized, for a board whose panel opens and closes beside it. */
	fitOnResize?: boolean;
	onViewport: (viewport: CameraViewport) => void;
}

export function CameraRig({
	command,
	scene,
	bounds,
	reducedMotion,
	lowAngle,
	fitOnResize = false,
	onViewport,
}: Readonly<CameraRigProps>) {
	const controls = useRef<ComponentRef<typeof MapControls>>(null);
	const goal = useRef<{ target: Vector3; zoom: number } | null>(null);
	const reported = useRef<CameraViewport | null>(null);
	const shownScene = useRef(scene);
	const camera = useThree((state) => state.camera) as OrthographicCameraImpl;
	const size = useThree((state) => state.size);
	const invalidate = useThree((state) => state.invalidate);
	const side = Math.min(size.width, size.height);
	const minZoom = side / (bounds * 2.8);
	const maxZoom = side / 4;

	const latestOnViewport = useRef(onViewport);
	latestOnViewport.current = onViewport;

	const report = useCallback(() => {
		const target = controls.current?.target;
		if (!target) return;
		const next = { x: target.x, z: target.z, span: side / camera.zoom };
		const last = reported.current;
		if (last && Math.abs(last.x - next.x) + Math.abs(last.z - next.z) + Math.abs(last.span - next.span) < 0.3) return;
		reported.current = next;
		latestOnViewport.current(next);
	}, [camera, side]);

	useEffect(() => {
		const current = controls.current;
		if (!current) return;
		const target = command.kind === "fly" ? new Vector3(...command.target) : current.target.clone();
		const zoom = command.kind === "fly" ? side / command.span : camera.zoom * command.factor;
		goal.current = { target, zoom: Math.min(maxZoom, Math.max(minZoom, zoom)) };
		if (shownScene.current !== scene) {
			// The new scene has its own coordinates: start already over the target, then
			// zoom in on a blueprint or pull back out to the world.
			shownScene.current = scene;
			const offset = camera.position.clone().sub(current.target);
			current.target.copy(target);
			camera.position.copy(target).add(offset);
			camera.zoom = goal.current.zoom * (scene === "world" ? 2 : 0.45);
			camera.updateProjectionMatrix();
		}
		invalidate();
		// Only a new command moves the camera; a resize alone must not re-frame the view, unless asked to.
	}, [command, fitOnResize ? side : 0]);

	useEffect(() => {
		const current = controls.current;
		if (!current) return;
		camera.position.copy(current.target).add(lowAngle ? BUILDING_OFFSET : ISOMETRIC_OFFSET);
		camera.updateProjectionMatrix();
		invalidate();
	}, [lowAngle]);

	useFrame((_, delta) => {
		const current = controls.current;
		const next = goal.current;
		if (!current || !next) return;
		const opening = command.nonce === 0;
		const amount = reducedMotion || opening ? 1 : 1 - Math.exp(-delta * 6);
		const offset = camera.position.clone().sub(current.target);
		current.target.lerp(next.target, amount);
		camera.position.copy(current.target).add(offset);
		camera.zoom += (next.zoom - camera.zoom) * amount;
		camera.updateProjectionMatrix();
		current.update();
		report();
		if (current.target.distanceTo(next.target) < 0.01 && Math.abs(camera.zoom - next.zoom) < 0.01) goal.current = null;
		invalidate();
	});

	// drei reconnects its pointer listeners whenever these handlers change identity, which
	// would drop a drag mid-gesture, so they must stay stable across re-renders.
	const stopFlying = useCallback(() => {
		goal.current = null;
	}, []);

	const keepOnPlatform = useCallback(() => {
		const current = controls.current;
		if (!current) return;
		const { target } = current;
		const clampedX = Math.min(bounds, Math.max(-bounds, target.x));
		const clampedZ = Math.min(bounds, Math.max(-bounds, target.z));
		if (clampedX !== target.x || clampedZ !== target.z) {
			camera.position.x += clampedX - target.x;
			camera.position.z += clampedZ - target.z;
			target.set(clampedX, target.y, clampedZ);
		}
		report();
	}, [bounds, camera, report]);

	return (
		<>
			<OrthographicCamera makeDefault position={ISOMETRIC_OFFSET.toArray()} near={1} far={400} zoom={minZoom} />
			<MapControls
				ref={controls}
				makeDefault
				enableDamping
				dampingFactor={0.14}
				screenSpacePanning={false}
				zoomToCursor
				minZoom={minZoom}
				maxZoom={maxZoom}
				minPolarAngle={0.5}
				maxPolarAngle={1.1}
				onStart={stopFlying}
				onChange={keepOnPlatform}
			/>
		</>
	);
}
