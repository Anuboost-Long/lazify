import { Clone, useGLTF } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";

import apiTerminal from "../../../../../asset/code-atlas/api_terminal.glb?url";
import componentArcade from "../../../../../asset/code-atlas/component_arcade.glb?url";
import controllerSpire from "../../../../../asset/code-atlas/controller_spire.glb?url";
import databaseVault from "../../../../../asset/code-atlas/database_vault.glb?url";
import servicesForge from "../../../../../asset/code-atlas/services_forge.glb?url";
import { DISTRICT_SIZE, type DistrictStyle, type Vec3 } from "../../lib/atlas-layout";
import { Three } from "./three-elements";

const ASSET_URLS: Record<DistrictStyle["asset"], string> = {
	api_terminal: apiTerminal,
	component_arcade: componentArcade,
	controller_spire: controllerSpire,
	database_vault: databaseVault,
	services_forge: servicesForge,
};

for (const url of Object.values(ASSET_URLS)) useGLTF.preload(url);

const EDGES: [number, number, number, number][] = [
	[0, -DISTRICT_SIZE / 2, DISTRICT_SIZE, 0.07],
	[0, DISTRICT_SIZE / 2, DISTRICT_SIZE, 0.07],
	[-DISTRICT_SIZE / 2, 0, 0.07, DISTRICT_SIZE],
	[DISTRICT_SIZE / 2, 0, 0.07, DISTRICT_SIZE],
];

/** A district's building; inside a blueprint the same model, smaller, stands for one of its folders. */
export function DistrictModel({ asset, scale = 1 }: Readonly<{ asset: DistrictStyle["asset"]; scale?: number }>) {
	const { scene } = useGLTF(ASSET_URLS[asset]);
	return <Clone object={scene} castShadow receiveShadow position={[0, 0.27 * scale, 0]} scale={scale} />;
}

interface DistrictSiteProps {
	center: Vec3;
	style: DistrictStyle;
	selected: boolean;
	hovered: boolean;
	/** A click selects the district; a double-click goes inside it. */
	onPress: (event: ThreeEvent<MouseEvent>) => void;
	onOpen: (event: ThreeEvent<MouseEvent>) => void;
	onHover: (hovering: boolean) => void;
}

export function DistrictSite({
	center,
	style,
	selected,
	hovered,
	onPress,
	onOpen,
	onHover,
}: Readonly<DistrictSiteProps>) {
	const lit = selected || hovered;

	return (
		<Three.Group position={center}>
			<Three.Group
				onClick={onPress}
				onDoubleClick={onOpen}
				onPointerOver={(event) => {
					event.stopPropagation();
					onHover(true);
				}}
				onPointerOut={() => onHover(false)}
			>
				<Three.Mesh position={[0, -0.25, 0]} receiveShadow castShadow>
					<Three.BoxGeometry args={[DISTRICT_SIZE, 0.7, DISTRICT_SIZE]} />
					<Three.MeshStandardMaterial color="#0f1d30" metalness={0.35} roughness={0.68} />
				</Three.Mesh>
				<DistrictModel asset={style.asset} />
			</Three.Group>

			{EDGES.map(([x, z, width, depth]) => (
				<Three.Mesh key={`${x}:${z}`} position={[x, 0.12, z]}>
					<Three.BoxGeometry args={[width, 0.05, depth]} />
					<Three.MeshStandardMaterial
						color={style.color}
						emissive={style.color}
						emissiveIntensity={lit ? 2.6 : 0.9}
						toneMapped={false}
					/>
				</Three.Mesh>
			))}

			<Three.PointLight color={style.color} intensity={12} distance={15} decay={2} position={[0, 4, 0]} />

			{selected ? (
				<Three.Mesh position={[0, 9, 0]}>
					<Three.CylinderGeometry args={[4.8, 4.8, 18, 32, 1, true]} />
					<Three.MeshBasicMaterial color={style.color} transparent opacity={0.06} depthWrite={false} />
				</Three.Mesh>
			) : null}
		</Three.Group>
	);
}
