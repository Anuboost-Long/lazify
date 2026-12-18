import { Grid } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import {
	BoxGeometry,
	CanvasTexture,
	Float32BufferAttribute,
	MeshStandardMaterial,
	Object3D,
	SRGBColorSpace,
	type InstancedMesh,
	type MeshBasicMaterial,
	type Points,
} from "three";

import { Three } from "./three-elements";

/** The city below: close enough under the platform to read as ground, far enough for the fog to soften it. */
const CITY_FLOOR = -26;
/** One city block, street included, and the street's width. */
const LOT = 8;
/** Wide enough that a building never reaches an avenue's kerb. */
const STREET = 3.2;
const STOREY = 1.2;
/** No rooftop rises higher than this, so the platform always floats clear above the city. */
const SKYLINE_TOP = -9;
const MAX_STOREYS = Math.floor((SKYLINE_TOP - CITY_FLOOR) / STOREY);
/** Every third street is a lit avenue with traffic. */
const AVENUE_EVERY = 3;

/** Deterministic, so the skyline is the same on every visit. */
function random(seed: number) {
	let state = seed;
	return () => {
		state = (state * 16807) % 2147483647;
		return state / 2147483647;
	};
}

interface Tower {
	x: number;
	z: number;
	/** Where it starts: the street, or the roof of the tower it crowns. */
	base: number;
	/** Whole units, so windows can be drawn at their real size. */
	width: number;
	storeys: number;
}

const topOf = (tower: Tower) => tower.base + tower.storeys * STOREY;

/** A facade drawn for one building size: two windows per unit across, one row per storey. */
function facade(width: number, storeys: number) {
	const columns = width * 2;
	const canvas = document.createElement("canvas");
	canvas.width = columns * 6;
	canvas.height = storeys * 6;
	const context = canvas.getContext("2d");
	if (context) {
		const next = random(width * 977 + storeys * 31 + 7);
		context.fillStyle = "#000000";
		context.fillRect(0, 0, canvas.width, canvas.height);
		for (let row = 0; row < storeys; row++) {
			for (let column = 0; column < columns; column++) {
				const roll = next();
				if (roll < 0.74) continue;
				context.fillStyle = roll < 0.93 ? "#ffcf8a" : "#7fdcff";
				context.fillRect(column * 6 + 1, row * 6 + 1, 4, 3);
			}
		}
	}
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	return texture;
}

/**
 * Lots on a street grid around (not under) the platform, each holding one to four
 * buildings. Downtown, nearest the platform, builds tallest.
 */
function cityPlan(reach: number, density: number) {
	const next = random(11);
	// A separate sequence decides which blocks are left empty, so thinning the city never reshuffles what stays.
	const keep = random(53);
	const extent = reach * 2.1;
	const clear = reach * 0.7;
	const span = Math.ceil(extent / LOT);
	const towers: Tower[] = [];

	for (let gx = -span; gx <= span; gx++) {
		for (let gz = -span; gz <= span; gz++) {
			const cx = gx * LOT;
			const cz = gz * LOT;
			const distance = Math.hypot(cx, cz);
			if (Math.max(Math.abs(cx), Math.abs(cz)) < clear || distance > extent) continue;
			// About a third of the blocks stay empty: dark plazas give the skyline gaps to breathe.
			if (next() < 0.34 || keep() > density) continue;
			const usable = LOT - STREET;
			const split = next() < 0.6 ? 1 : 2;
			const parcel = usable / split;
			for (let px = 0; px < split; px++) {
				for (let pz = 0; pz < split; pz++) {
					const x = cx - usable / 2 + parcel * (px + 0.5);
					const z = cz - usable / 2 + parcel * (pz + 0.5);
					const width = Math.max(2, Math.min(5, Math.floor(parcel - 0.3)));
					const downtown = 1 - Math.min(1, (distance - clear) / (extent - clear));
					const storeys = Math.min(
						MAX_STOREYS - (MAX_STOREYS % 4),
						4 * Math.round(0.6 + next() * 1.2 + downtown * 1.4),
					);
					const tower = { x, z, base: CITY_FLOOR, width, storeys };
					towers.push(tower);
					const crown = 4;
					if (storeys >= 10 && width > 2 && topOf(tower) + crown * STOREY <= SKYLINE_TOP && next() < 0.6) {
						towers.push({ x, z, base: topOf(tower), width: width - 1, storeys: crown });
					}
				}
			}
		}
	}

	return { towers, extent };
}

/** Every building of one size, in a single draw: lit facades, dark roofs. */
function TowerClass({ towers, width, storeys }: Readonly<{ towers: Tower[]; width: number; storeys: number }>) {
	const mesh = useRef<InstancedMesh>(null);
	const geometry = useMemo(() => new BoxGeometry(1, 1, 1), []);
	const materials = useMemo(() => {
		const windows = facade(width, storeys);
		const side = new MeshStandardMaterial({
			color: "#0b1526",
			metalness: 0.4,
			roughness: 0.55,
			emissive: "#ffffff",
			emissiveMap: windows,
			emissiveIntensity: 0.5,
		});
		const roof = new MeshStandardMaterial({ color: "#101d31", metalness: 0.5, roughness: 0.6 });
		return [side, side, roof, roof, side, side];
	}, [width, storeys]);

	useLayoutEffect(() => {
		const dummy = new Object3D();
		const height = storeys * STOREY;
		towers.forEach((tower, at) => {
			dummy.position.set(tower.x, tower.base + height / 2, tower.z);
			dummy.scale.set(width, height, width);
			dummy.updateMatrix();
			mesh.current?.setMatrixAt(at, dummy.matrix);
		});
		if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
	}, [towers, width, storeys]);

	return <Three.InstancedMesh ref={mesh} args={[geometry, materials, towers.length]} />;
}

/** Red aviation lights on the tallest roofs, blinking together. */
function Beacons({ towers, animate }: Readonly<{ towers: Tower[]; animate: boolean }>) {
	const mesh = useRef<InstancedMesh>(null);
	const material = useRef<MeshBasicMaterial>(null);

	useLayoutEffect(() => {
		const dummy = new Object3D();
		towers.forEach((tower, at) => {
			dummy.position.set(tower.x, topOf(tower) + 0.5, tower.z);
			dummy.updateMatrix();
			mesh.current?.setMatrixAt(at, dummy.matrix);
		});
		if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
	}, [towers]);

	useFrame(({ clock }) => {
		if (!animate || !material.current) return;
		material.current.opacity = Math.sin(clock.elapsedTime * 2.4) > 0.55 ? 1 : 0.15;
	});

	return (
		<Three.InstancedMesh ref={mesh} args={[undefined, undefined, towers.length]}>
			<Three.SphereGeometry args={[0.35, 8, 8]} />
			<Three.MeshBasicMaterial ref={material} color="#ff4d5e" transparent toneMapped={false} />
		</Three.InstancedMesh>
	);
}

/** Motes of light drifting up past the platform. */
function Motes({ reach, animate }: Readonly<{ reach: number; animate: boolean }>) {
	const points = useRef<Points>(null);
	const positions = useMemo(() => {
		const next = random(733);
		const values: number[] = [];
		for (let at = 0; at < 80; at++)
			values.push((next() - 0.5) * reach * 3, CITY_FLOOR + next() * 70, (next() - 0.5) * reach * 3);
		return new Float32BufferAttribute(values, 3);
	}, [reach]);

	useFrame((_, delta) => {
		if (!animate) return;
		for (let at = 0; at < positions.count; at++) {
			const y = positions.getY(at) + delta * (0.6 + (at % 5) * 0.25);
			positions.setY(at, y > CITY_FLOOR + 70 ? CITY_FLOOR : y);
		}
		positions.needsUpdate = true;
	});

	return (
		<Three.Points ref={points}>
			<Three.BufferGeometry attributes-position={positions} />
			<Three.PointsMaterial
				color="#7fe3ff"
				size={2.2}
				sizeAttenuation={false}
				transparent
				opacity={0.55}
				depthWrite={false}
			/>
		</Three.Points>
	);
}

/** The night city the platform floats above: streets, skyline, traffic, beacons, searchlights and rising light. */
/**
 * The city backs off as the platform fills: `busyness` is how many buildings
 * the platform itself holds, and the more it holds, the fewer blocks, avenues
 * and cars are drawn below.
 */
export function NightCity({
	reach,
	busyness,
	animate,
}: Readonly<{ reach: number; busyness: number; animate: boolean }>) {
	const density = Math.min(1, Math.max(0.3, 1.15 - busyness / 24));
	const plan = useMemo(() => cityPlan(reach, density), [reach, density]);
	const classes = useMemo(() => {
		const bySize = new Map<string, Tower[]>();
		for (const tower of plan.towers) {
			const key = `${tower.width}:${tower.storeys}`;
			bySize.set(key, [...(bySize.get(key) ?? []), tower]);
		}
		return [...bySize.entries()];
	}, [plan]);
	const tallest = useMemo(() => [...plan.towers].sort((a, b) => topOf(b) - topOf(a)).slice(0, 30), [plan]);

	return (
		<Three.Group>
			<Three.Mesh position={[0, CITY_FLOOR - 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
				<Three.CircleGeometry args={[plan.extent * 5, 48]} />
				<Three.MeshStandardMaterial color="#060d19" roughness={1} />
			</Three.Mesh>
			<Grid
				args={[plan.extent * 2.6, plan.extent * 2.6]}
				position={[LOT / 2, CITY_FLOOR + 0.02, LOT / 2]}
				cellSize={LOT}
				cellThickness={1}
				cellColor="#101d30"
				sectionSize={LOT * AVENUE_EVERY}
				sectionThickness={1}
				sectionColor="#101d30"
				fadeDistance={plan.extent * 6}
				fadeStrength={1}
			/>
			{classes.map(([key, towers]) => (
				<TowerClass key={key} towers={towers} width={towers[0].width} storeys={towers[0].storeys} />
			))}
			<Beacons towers={tallest} animate={animate} />
			<Motes reach={reach} animate={animate} />
		</Three.Group>
	);
}
