import { Clone, useGLTF } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { useMemo } from "react";
import { BufferGeometry, Mesh, type Material, type Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import cutawayOffice from "../../../../../asset/code-atlas/cutaway/cutaway_office.glb?url";
import {
	FLOOR_DEPTH,
	FLOOR_HEIGHT,
	FLOOR_TEMPLATES,
	FLOOR_WIDTH,
	floorBottom,
	type Building,
} from "../../lib/atlas-building";
import { Three } from "./three-elements";

useGLTF.preload(cutawayOffice);

/** The one accent: the selected floor. Everything else stays graphite. */
const ACCENT = "#a78bfa";
const EDGE = 0.07;

interface ModelParts {
	base: Mesh[];
	roof: Mesh[];
	floors: Mesh[][];
}

/**
 * One mesh per material instead of one per part: a floor drops from ~30 draw calls to a
 * handful, which is what keeps panning a tall tower smooth. Geometry is baked in place.
 */
function mergedByMaterial(meshes: Mesh[]): Mesh[] {
	const byMaterial = new Map<Material, BufferGeometry[]>();
	for (const mesh of meshes) {
		if (Array.isArray(mesh.material)) continue;
		mesh.updateWorldMatrix(true, false);
		const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
		geometry.applyMatrix4(mesh.matrixWorld);
		for (const name of Object.keys(geometry.attributes)) {
			if (name !== "position" && name !== "normal") geometry.deleteAttribute(name);
		}
		if (!geometry.attributes.normal) geometry.computeVertexNormals();
		byMaterial.set(mesh.material, [...(byMaterial.get(mesh.material) ?? []), geometry]);
	}
	return [...byMaterial].flatMap(([material, geometries]) => {
		const merged = mergeGeometries(geometries);
		return merged ? [new Mesh(merged, material)] : [];
	});
}

/** Sorts the model's meshes into base, roof and its seven storeys by their `GROUP__part__material` names. */
function partsOf(scene: Object3D): ModelParts {
	const byGroup = new Map<string, Mesh[]>();
	scene.traverse((object) => {
		if (!(object instanceof Mesh)) return;
		const group = object.name.split("__")[0];
		byGroup.set(group, [...(byGroup.get(group) ?? []), object]);
	});
	const storeys = [...byGroup.keys()].filter((name) => /^F\d\d_/.test(name)).sort((a, b) => a.localeCompare(b));
	return {
		base: mergedByMaterial(byGroup.get("BASE_Foundation") ?? []),
		roof: mergedByMaterial(byGroup.get("ROOF_Hvac") ?? []),
		floors: storeys.map((name) => mergedByMaterial(byGroup.get(name) ?? [])),
	};
}

/** A glowing outline of a floor plate's edge. */
function EdgeFrame({ y, intensity }: Readonly<{ y: number; intensity: number }>) {
	const bars = [
		[0, -FLOOR_DEPTH / 2, FLOOR_WIDTH, EDGE],
		[0, FLOOR_DEPTH / 2, FLOOR_WIDTH, EDGE],
		[-FLOOR_WIDTH / 2, 0, EDGE, FLOOR_DEPTH],
		[FLOOR_WIDTH / 2, 0, EDGE, FLOOR_DEPTH],
	];
	return (
		<Three.Group position={[0, y, 0]}>
			{bars.map(([x, z, width, depth]) => (
				<Three.Mesh key={`${x}:${z}`} position={[x, 0, z]}>
					<Three.BoxGeometry args={[width, EDGE, depth]} />
					<Three.MeshStandardMaterial
						color={ACCENT}
						emissive={ACCENT}
						emissiveIntensity={intensity}
						toneMapped={false}
					/>
				</Three.Mesh>
			))}
		</Three.Group>
	);
}

interface BuildingSceneProps {
	building: Building;
	/** Which of the model's storeys each floor uses, bottom to top. */
	templates: number[];
	/** The floor holding the selection; none when the whole building is selected. */
	activeFloorId: string | null;
	hoveredId: string | null;
	press: (id: string) => (event: ThreeEvent<MouseEvent>) => void;
	open: (id: string) => (event: ThreeEvent<MouseEvent>) => void;
	hover: (id: string) => (hovering: boolean) => void;
	onGround: (event: ThreeEvent<MouseEvent>) => void;
}

/**
 * A folder as one cut-away tower built from the model in `asset/code-atlas/cutaway`:
 * its lobby, a storey per floor, and the roof. The model is Z-up, so each part is
 * turned upright here. The model itself is never altered; only a floor's outline lights up.
 */
export function BuildingScene({
	building,
	templates,
	activeFloorId,
	hoveredId,
	press,
	open,
	hover,
	onGround,
}: Readonly<BuildingSceneProps>) {
	const { scene } = useGLTF(cutawayOffice);
	const parts = useMemo(() => partsOf(scene), [scene]);
	const pointer = (id: string) => ({
		onClick: press(id),
		onDoubleClick: open(id),
		onPointerOver: (event: ThreeEvent<PointerEvent>) => {
			event.stopPropagation();
			hover(id)(true);
		},
		onPointerOut: () => hover(id)(false),
	});
	const roofShift = (building.floors.length - FLOOR_TEMPLATES) * FLOOR_HEIGHT;

	return (
		<Three.Group>
			<Three.Group onClick={onGround}>
				<Three.Group rotation={[-Math.PI / 2, 0, 0]} {...pointer(building.sceneId)}>
					<Clone object={parts.base} />
				</Three.Group>
			</Three.Group>

			<Three.PointLight
				color="#cfe0ff"
				intensity={1.6}
				distance={building.height * 4}
				decay={1.5}
				position={[FLOOR_WIDTH, building.height * 0.5, FLOOR_DEPTH]}
			/>

			{building.floors.map((floor, at) => {
				const template = templates[at];
				const shift = floorBottom(floor.level) - floorBottom(template + 1);
				const selected = activeFloorId === floor.id;
				const lit = hoveredId === floor.id;
				return (
					<Three.Group key={floor.id} {...pointer(floor.id)}>
						<Three.Group rotation={[-Math.PI / 2, 0, 0]} position={[0, shift, 0]}>
							<Clone object={parts.floors[template] ?? []} />
						</Three.Group>
						{selected || lit ? (
							<EdgeFrame y={floorBottom(floor.level) + FLOOR_HEIGHT} intensity={selected ? 2.4 : 1} />
						) : null}
						{selected ? (
							<Three.Mesh position={[0, floorBottom(floor.level) + FLOOR_HEIGHT / 2, 0]}>
								<Three.BoxGeometry args={[FLOOR_WIDTH + 0.3, FLOOR_HEIGHT, FLOOR_DEPTH + 0.3]} />
								<Three.MeshBasicMaterial color={ACCENT} transparent opacity={0.12} depthWrite={false} />
							</Three.Mesh>
						) : null}
					</Three.Group>
				);
			})}

			<Three.Group rotation={[-Math.PI / 2, 0, 0]} position={[0, roofShift, 0]}>
				<Clone object={parts.roof} />
			</Three.Group>
		</Three.Group>
	);
}
