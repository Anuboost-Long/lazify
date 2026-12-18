import { Grid, QuadraticBezierLine } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { Suspense } from "react";

import { useAppTheme } from "../../hooks/use-app-theme";
import type { AtlasLink } from "../../lib/atlas-graph";
import type { BlueprintLayout, DistrictStyle, TowerPlacement, Vec3 } from "../../lib/atlas-layout";
import { DistrictModel } from "./DistrictSite";
import { FileTower } from "./FileTower";
import { SURFACE } from "./surfaces";
import { Three } from "./three-elements";

const LINK_HEIGHT = 0.6;
/** A folder's building is its district's model at this size: big beside the files, smaller than a district. */
const FOLDER_SCALE = 0.55;
/** Roughly where a folder building's roof is, for its label. */
export const FOLDER_TOP = 6;

interface DistrictBlueprintProps {
	blueprint: BlueprintLayout;
	color: string;
	/** The district's look, which its folders' buildings share. */
	style: DistrictStyle;
	/** Only the links worth drawing: the selection's, or all of them on request. */
	links: AtlasLink[];
	/** The gates those links lead through; the rest stay hidden. */
	openGates: Set<string>;
	selectedId: string | null;
	hoveredId: string | null;
	colorOf: (districtId: string) => string;
	press: (id: string) => (event: ThreeEvent<MouseEvent>) => void;
	open: (id: string) => (event: ThreeEvent<MouseEvent>) => void;
	hover: (id: string) => (hovering: boolean) => void;
	/** A click on the slab itself, between buildings. */
	onGround: (event: ThreeEvent<MouseEvent>) => void;
}

function Gate({
	position,
	color,
	lit,
	onPress,
	onHover,
}: Readonly<{
	position: Vec3;
	color: string;
	lit: boolean;
	onPress: (event: ThreeEvent<MouseEvent>) => void;
	onHover: (hovering: boolean) => void;
}>) {
	const glow = lit ? 2.8 : 1.2;
	const surface = SURFACE[useAppTheme()];
	return (
		<Three.Group
			position={position}
			onClick={onPress}
			onPointerOver={(event) => {
				event.stopPropagation();
				onHover(true);
			}}
			onPointerOut={() => onHover(false)}
		>
			<Three.Mesh position={[0, 0.15, 0]} receiveShadow>
				<Three.BoxGeometry args={[3, 0.3, 3]} />
				<Three.MeshStandardMaterial color={surface.gate} metalness={0.5} roughness={0.5} />
			</Three.Mesh>
			{[-1, 1].map((side) => (
				<Three.Mesh key={side} position={[side * 1.1, 1.5, side * 1.1]} castShadow>
					<Three.BoxGeometry args={[0.35, 2.6, 0.35]} />
					<Three.MeshStandardMaterial color={surface.post} metalness={0.7} roughness={0.35} />
				</Three.Mesh>
			))}
			<Three.Mesh position={[0, 2.9, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
				<Three.BoxGeometry args={[3.5, 0.3, 0.4]} />
				<Three.MeshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} toneMapped={false} />
			</Three.Mesh>
			<Three.Mesh position={[0, 0.32, 0]}>
				<Three.CylinderGeometry args={[0.9, 0.9, 0.04, 24]} />
				<Three.MeshStandardMaterial color={color} emissive={color} emissiveIntensity={glow * 0.6} toneMapped={false} />
			</Three.Mesh>
		</Three.Group>
	);
}

/** A folder inside the open one: a big building that opens a layer deeper on double-click. */
function FolderHall({
	tower,
	style,
	selected,
	hovered,
	onPress,
	onOpen,
	onHover,
}: Readonly<{
	tower: TowerPlacement;
	style: DistrictStyle;
	selected: boolean;
	hovered: boolean;
	onPress: (event: ThreeEvent<MouseEvent>) => void;
	onOpen: (event: ThreeEvent<MouseEvent>) => void;
	onHover: (hovering: boolean) => void;
}>) {
	const lit = selected || hovered;
	const surface = SURFACE[useAppTheme()];
	return (
		<Three.Group
			position={tower.position}
			onClick={onPress}
			onDoubleClick={onOpen}
			onPointerOver={(event) => {
				event.stopPropagation();
				onHover(true);
			}}
			onPointerOut={() => onHover(false)}
		>
			<Three.Mesh position={[0, 0.12, 0]} receiveShadow>
				<Three.BoxGeometry args={[tower.footprint, 0.24, tower.footprint]} />
				<Three.MeshStandardMaterial color={surface.hall} metalness={0.35} roughness={0.68} />
			</Three.Mesh>
			<Three.Mesh position={[0, 0.26, 0]}>
				<Three.BoxGeometry args={[tower.footprint + 0.1, 0.04, tower.footprint + 0.1]} />
				<Three.MeshStandardMaterial
					color={style.color}
					emissive={style.color}
					emissiveIntensity={lit ? 2.2 : 0.7}
					toneMapped={false}
				/>
			</Three.Mesh>
			<Suspense fallback={null}>
				<Three.Group position={[0, 0.24, 0]}>
					<DistrictModel asset={style.asset} scale={FOLDER_SCALE} />
				</Three.Group>
			</Suspense>
			{selected ? (
				<Three.Mesh position={[0, 7, 0]}>
					<Three.CylinderGeometry args={[tower.footprint * 0.5, tower.footprint * 0.5, 14, 24, 1, true]} />
					<Three.MeshBasicMaterial color={style.color} transparent opacity={0.07} depthWrite={false} />
				</Three.Mesh>
			) : null}
		</Three.Group>
	);
}

/**
 * A district opened on its own: its files as towers on a blueprint slab, the links
 * between them, and a gate for each district it talks to.
 */
export function DistrictBlueprint({
	blueprint,
	color,
	links,
	style,
	openGates,
	selectedId,
	hoveredId,
	colorOf,
	press,
	open,
	hover,
	onGround,
}: Readonly<DistrictBlueprintProps>) {
	const size = blueprint.bounds * 2;
	const surface = SURFACE[useAppTheme()];
	const endOf = (id: string): Vec3 | undefined => {
		const at = blueprint.positions.get(id) ?? blueprint.gates.get(id);
		return at && [at[0], LINK_HEIGHT, at[2]];
	};

	return (
		<Three.Group>
			<Three.Group onClick={onGround}>
				<Three.Mesh position={[0, -0.5, 0]} receiveShadow>
					<Three.BoxGeometry args={[size, 1, size]} />
					<Three.MeshStandardMaterial color={surface.slab} metalness={0.35} roughness={0.8} />
				</Three.Mesh>
				<Three.Mesh position={[0, -1.4, 0]}>
					<Three.BoxGeometry args={[size - 1.6, 0.8, size - 1.6]} />
					<Three.MeshStandardMaterial color={surface.slabBase} metalness={0.3} roughness={0.9} />
				</Three.Mesh>
				<Grid
					args={[size - 0.4, size - 0.4]}
					position={[0, 0.02, 0]}
					cellSize={1}
					cellThickness={0.5}
					cellColor={surface.cell}
					sectionSize={5}
					sectionThickness={1}
					sectionColor={surface.section}
					fadeDistance={500}
				/>
				{[
					[0, -size / 2, size, 0.1],
					[0, size / 2, size, 0.1],
					[-size / 2, 0, 0.1, size],
					[size / 2, 0, 0.1, size],
				].map(([x, z, width, depth]) => (
					<Three.Mesh key={`${x}:${z}`} position={[x, 0.02, z]}>
						<Three.BoxGeometry args={[width, 0.06, depth]} />
						<Three.MeshStandardMaterial color={color} emissive={color} emissiveIntensity={0.7} toneMapped={false} />
					</Three.Mesh>
				))}
			</Three.Group>
			<Three.PointLight color={color} intensity={6} distance={size * 1.4} decay={2} position={[0, 12, 0]} />

			{blueprint.towers.map((tower) =>
				tower.folder ? (
					<FolderHall
						key={tower.id}
						tower={tower}
						style={style}
						selected={selectedId === tower.id}
						hovered={hoveredId === tower.id}
						onPress={press(tower.id)}
						onOpen={open(tower.id)}
						onHover={hover(tower.id)}
					/>
				) : (
					<FileTower
						key={tower.id}
						tower={tower}
						color={color}
						selected={selectedId === tower.id}
						hovered={hoveredId === tower.id}
						onPress={tower.file ? press(tower.id) : onGround}
						onOpen={open(tower.id)}
						onHover={hover(tower.id)}
					/>
				),
			)}

			{[...blueprint.gates]
				.filter(([id]) => openGates.has(id))
				.map(([districtId, position]) => (
					<Gate
						key={districtId}
						position={position}
						color={colorOf(districtId)}
						lit={hoveredId === districtId}
						onPress={open(districtId)}
						onHover={hover(districtId)}
					/>
				))}

			{links.map((link) => {
				const start = endOf(link.from);
				const end = endOf(link.to);
				if (!start || !end) return null;
				const outside = [link.from, link.to].find((id) => blueprint.gates.has(id));
				const focusColor = outside ? colorOf(outside) : color;
				const lift = 1.5 + Math.hypot(end[0] - start[0], end[2] - start[2]) * 0.18;
				return (
					<QuadraticBezierLine
						key={`${link.from}->${link.to}`}
						start={start}
						end={end}
						mid={[(start[0] + end[0]) / 2, LINK_HEIGHT + lift, (start[2] + end[2]) / 2]}
						color={focusColor}
						lineWidth={2.6}
						dashed={link.confidence === "inferred"}
						dashSize={0.5}
						gapSize={0.4}
						transparent
						opacity={0.95}
					/>
				);
			})}
		</Three.Group>
	);
}
