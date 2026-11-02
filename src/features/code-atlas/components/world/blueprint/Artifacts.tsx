import { Edges } from "@react-three/drei";
import { useContext, type ReactNode } from "react";

import type { AssetKey } from "../../../lib/blueprint-model";
import { Three } from "../three-elements";
import { blend, ToneContext, TONES } from "./tones";

/** Idle artifacts are graphite with a flat top piece in their kind's colour; they don't glow, and the lit one does. */
export const BLUEPRINT_ACCENT = "#a78bfa";
const BODY = "#4a5878";
const BODY_LIGHT = "#6b7a9c";
const PANEL = "#b4bfd8";
const DARK = "#2a3350";
/** Crisp outlines on every part give the kit its drafted look and keep shapes readable at a distance. */
const EDGE_LINE = "#7f90b8";

interface PartProps {
	position?: [number, number, number];
	rotation?: [number, number, number];
	color?: string;
	/** The part that carries the kind's colour: flat when idle, glowing when lit. */
	glow?: boolean;
	lit: boolean;
	children: ReactNode;
}

function Part({ position, rotation, color = BODY, glow = false, lit, children }: Readonly<PartProps>) {
	const tone = useContext(ToneContext);
	const accent = glow && lit;
	return (
		<Three.Mesh position={position} rotation={rotation}>
			{children}
			<Three.MeshStandardMaterial
				color={glow ? tone : color}
				emissive={accent ? tone : "#000000"}
				emissiveIntensity={accent ? 1.1 : 0}
				metalness={0.5}
				roughness={0.38}
				toneMapped={false}
			/>
			<Edges threshold={25} color={accent ? blend(tone, "#ffffff", 0.6) : EDGE_LINE} lineWidth={1} />
		</Three.Mesh>
	);
}

const box = (width: number, height: number, depth: number) => <Three.BoxGeometry args={[width, height, depth]} />;
const cylinder = (radius: number, height: number, sides = 20) => (
	<Three.CylinderGeometry args={[radius, radius, height, sides]} />
);

interface ArtifactProps {
	lit: boolean;
}

/** The project itself: a central terminal on a stepped plinth. */
function Core({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.3, 0]} lit={lit}>
				{box(3.4, 0.6, 3.4)}
			</Part>
			<Part position={[0, 0.75, 0]} color={BODY_LIGHT} lit={lit}>
				{box(2.6, 0.3, 2.6)}
			</Part>
			<Part position={[0, 1.7, 0]} color={DARK} lit={lit}>
				{box(1.5, 1.6, 1.5)}
			</Part>
			<Part position={[0, 2.6, 0]} glow lit={lit}>
				{box(1.7, 0.16, 1.7)}
			</Part>
			<Part position={[0, 1.7, 0.78]} color={PANEL} lit={lit}>
				{box(1.1, 0.9, 0.06)}
			</Part>
		</>
	);
}

/** A real directory: a folder platform with its tab. */
function Dock({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.25, 0]} lit={lit}>
				{box(3, 0.5, 2.2)}
			</Part>
			<Part position={[-0.85, 0.62, -0.95]} color={BODY_LIGHT} lit={lit}>
				{box(1.1, 0.24, 0.3)}
			</Part>
			<Part position={[0, 0.7, 0.1]} color={BODY_LIGHT} lit={lit}>
				{box(2.7, 0.4, 1.8)}
			</Part>
			<Part position={[0, 0.94, 0.1]} glow lit={lit}>
				{box(2.7, 0.08, 1.8)}
			</Part>
		</>
	);
}

/** A UI component: layered screen panels. */
function Component({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[-0.5, 0.9, -0.5]} rotation={[0, 0.3, 0]} color={BODY_LIGHT} lit={lit}>
				{box(1.8, 1.4, 0.12)}
			</Part>
			<Part position={[0, 0.75, 0]} rotation={[0, 0.3, 0]} lit={lit}>
				{box(1.8, 1.4, 0.12)}
			</Part>
			<Part position={[0.5, 0.6, 0.5]} rotation={[0, 0.3, 0]} color={PANEL} lit={lit}>
				{box(1.8, 1.4, 0.12)}
			</Part>
			<Part position={[0.5, 1.05, 0.58]} rotation={[0, 0.3, 0]} glow lit={lit}>
				{box(1.1, 0.14, 0.04)}
			</Part>
		</>
	);
}

/** A service or business logic: two meshed gears. */
function Service({ lit }: Readonly<ArtifactProps>) {
	const teeth = Array.from({ length: 8 }, (_, at) => (at * Math.PI) / 4);
	return (
		<>
			<Three.Group position={[-0.7, 0.9, 0]}>
				<Part color={BODY_LIGHT} lit={lit}>
					{cylinder(0.8, 0.4)}
				</Part>
				{teeth.map((angle) => (
					<Part
						key={angle}
						position={[Math.cos(angle) * 0.92, 0, Math.sin(angle) * 0.92]}
						rotation={[0, -angle, 0]}
						lit={lit}
					>
						{box(0.3, 0.4, 0.3)}
					</Part>
				))}
				<Part position={[0, 0.25, 0]} glow lit={lit}>
					{cylinder(0.3, 0.12)}
				</Part>
			</Three.Group>
			<Three.Group position={[0.85, 0.7, 0.3]}>
				<Part lit={lit}>{cylinder(0.55, 0.4)}</Part>
				{teeth.map((angle) => (
					<Part
						key={angle}
						position={[Math.cos(angle) * 0.64, 0, Math.sin(angle) * 0.64]}
						rotation={[0, -angle, 0]}
						color={BODY_LIGHT}
						lit={lit}
					>
						{box(0.22, 0.4, 0.22)}
					</Part>
				))}
			</Three.Group>
		</>
	);
}

/** Imports: interlocking cubes. */
function Imports({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[-0.5, 0.45, 0.4]} rotation={[0, 0.4, 0]} lit={lit}>
				{box(0.9, 0.9, 0.9)}
			</Part>
			<Part position={[0.6, 0.4, 0.3]} rotation={[0, -0.3, 0]} color={BODY_LIGHT} lit={lit}>
				{box(0.8, 0.8, 0.8)}
			</Part>
			<Part position={[0.1, 0.4, -0.7]} rotation={[0, 0.8, 0]} color={PANEL} lit={lit}>
				{box(0.8, 0.8, 0.8)}
			</Part>
			<Part position={[0, 1.25, 0]} rotation={[0, 0.2, 0]} glow lit={lit}>
				{box(0.8, 0.8, 0.8)}
			</Part>
		</>
	);
}

/** Persistent data: stacked canisters. */
function Data({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.3, 0]} lit={lit}>
				{cylinder(1.1, 0.5, 28)}
			</Part>
			<Part position={[0, 0.8, 0]} color={BODY_LIGHT} lit={lit}>
				{cylinder(1.1, 0.5, 28)}
			</Part>
			<Part position={[0, 1.3, 0]} lit={lit}>
				{cylinder(1.1, 0.5, 28)}
			</Part>
			<Part position={[0, 1.58, 0]} glow lit={lit}>
				{cylinder(1.14, 0.08, 28)}
			</Part>
		</>
	);
}

/** An API route or entry point: a gateway arch. */
function Gateway({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[-1, 0.9, 0]} lit={lit}>
				{box(0.4, 1.8, 0.7)}
			</Part>
			<Part position={[1, 0.9, 0]} lit={lit}>
				{box(0.4, 1.8, 0.7)}
			</Part>
			<Part position={[0, 1.9, 0]} color={BODY_LIGHT} lit={lit}>
				{box(2.8, 0.4, 0.8)}
			</Part>
			<Part position={[0, 0.12, 0]} color={PANEL} lit={lit}>
				{box(1.6, 0.06, 1.2)}
			</Part>
			<Part position={[0, 1.62, 0]} glow lit={lit}>
				{box(1.6, 0.08, 0.5)}
			</Part>
		</>
	);
}

/** Render and outputs: a display on a stand. */
function Output({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.15, 0]} lit={lit}>
				{box(1.4, 0.3, 1)}
			</Part>
			<Part position={[0, 0.7, 0]} lit={lit}>
				{box(0.3, 0.8, 0.3)}
			</Part>
			<Part position={[0, 1.55, 0]} rotation={[-0.2, 0, 0]} color={DARK} lit={lit}>
				{box(2.6, 1.5, 0.2)}
			</Part>
			<Part position={[0, 1.55, 0.12]} rotation={[-0.2, 0, 0]} color={PANEL} glow lit={lit}>
				{box(2.3, 1.2, 0.04)}
			</Part>
		</>
	);
}

/** Types and interfaces: layered specification sheets. */
function Types({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.12, 0]} rotation={[0, 0.1, 0]} lit={lit}>
				{box(2.4, 0.16, 1.8)}
			</Part>
			<Part position={[0, 0.38, 0]} rotation={[0, -0.12, 0]} color={BODY_LIGHT} lit={lit}>
				{box(2.4, 0.16, 1.8)}
			</Part>
			<Part position={[0, 0.64, 0]} rotation={[0, 0.2, 0]} color={PANEL} lit={lit}>
				{box(2.4, 0.16, 1.8)}
			</Part>
			<Part position={[0, 0.9, 0]} rotation={[0, -0.05, 0]} glow lit={lit}>
				{box(2.4, 0.16, 1.8)}
			</Part>
		</>
	);
}

/** Constants and config: a settings console with dials. */
function Constants({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.4, 0]} lit={lit}>
				{box(2.6, 0.8, 1.4)}
			</Part>
			<Part position={[0, 0.88, 0.1]} rotation={[0.35, 0, 0]} color={BODY_LIGHT} lit={lit}>
				{box(2.4, 0.2, 1.1)}
			</Part>
			{[-0.8, 0, 0.8].map((x) => (
				<Part key={x} position={[x, 1.05, 0.2]} glow lit={lit}>
					{cylinder(0.22, 0.14)}
				</Part>
			))}
		</>
	);
}

/** State: a tall data canister. */
function State({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.9, 0]} lit={lit}>
				{cylinder(0.75, 1.8, 24)}
			</Part>
			<Part position={[0, 1.9, 0]} color={BODY_LIGHT} lit={lit}>
				<Three.SphereGeometry args={[0.75, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
			</Part>
			<Part position={[0, 1, 0]} glow lit={lit}>
				{cylinder(0.78, 0.1, 24)}
			</Part>
		</>
	);
}

/** Hooks and lifecycle: a loop on a terminal. */
function Hooks({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.2, 0]} lit={lit}>
				{box(1.8, 0.4, 1.4)}
			</Part>
			<Part position={[0, 1.3, 0]} rotation={[Math.PI / 2, 0, 0]} glow lit={lit}>
				<Three.TorusGeometry args={[0.8, 0.18, 12, 28]} />
			</Part>
			<Part position={[0, 0.7, 0]} color={BODY_LIGHT} lit={lit}>
				{cylinder(0.14, 0.7)}
			</Part>
		</>
	);
}

/** Effects and I/O: a pulse actuator. */
function Effects({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.2, 0]} lit={lit}>
				{cylinder(1.1, 0.4, 28)}
			</Part>
			<Part position={[0, 0.9, 0]} color={BODY_LIGHT} lit={lit}>
				<Three.ConeGeometry args={[0.7, 1.2, 4]} />
			</Part>
			<Part position={[0, 1.7, 0]} glow lit={lit}>
				<Three.SphereGeometry args={[0.28, 16, 12]} />
			</Part>
		</>
	);
}

/** A function: one gear on a pedestal. */
function FunctionArtifact({ lit }: Readonly<ArtifactProps>) {
	const teeth = Array.from({ length: 10 }, (_, at) => (at * Math.PI) / 5);
	return (
		<>
			<Part position={[0, 0.25, 0]} lit={lit}>
				{cylinder(0.9, 0.5)}
			</Part>
			<Three.Group position={[0, 0.9, 0]}>
				<Part color={BODY_LIGHT} lit={lit}>
					{cylinder(0.8, 0.36)}
				</Part>
				{teeth.map((angle) => (
					<Part
						key={angle}
						position={[Math.cos(angle) * 0.92, 0, Math.sin(angle) * 0.92]}
						rotation={[0, -angle, 0]}
						lit={lit}
					>
						{box(0.26, 0.36, 0.26)}
					</Part>
				))}
				<Part position={[0, 0.22, 0]} glow lit={lit}>
					{cylinder(0.32, 0.1)}
				</Part>
			</Three.Group>
		</>
	);
}

/** Tests: a laboratory flask. */
function Tests({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.15, 0]} lit={lit}>
				{box(1.8, 0.3, 1.8)}
			</Part>
			<Part position={[0, 0.8, 0]} color={BODY_LIGHT} lit={lit}>
				<Three.CylinderGeometry args={[0.25, 0.85, 1, 20]} />
			</Part>
			<Part position={[0, 1.5, 0]} lit={lit}>
				{cylinder(0.25, 0.5)}
			</Part>
			<Part position={[0, 0.5, 0]} glow lit={lit}>
				{cylinder(0.7, 0.1)}
			</Part>
		</>
	);
}

/** Something with no known role: a neutral document slab, never a made-up meaning. */
function Slab({ lit }: Readonly<ArtifactProps>) {
	return (
		<>
			<Part position={[0, 0.2, 0]} lit={lit}>
				{box(2.2, 0.4, 2.8)}
			</Part>
			<Part position={[0.6, 0.44, -0.9]} color={PANEL} lit={lit}>
				{box(0.8, 0.06, 0.8)}
			</Part>
			<Part position={[-0.2, 0.44, 0.4]} glow lit={lit}>
				{box(1.4, 0.06, 0.1)}
			</Part>
			<Part position={[-0.2, 0.44, 0.8]} color={BODY_LIGHT} lit={lit}>
				{box(1.4, 0.06, 0.1)}
			</Part>
		</>
	);
}

const ARTIFACTS: Record<AssetKey, (props: ArtifactProps) => ReactNode> = {
	core: Core,
	dock: Dock,
	component: Component,
	service: Service,
	imports: Imports,
	data: Data,
	gateway: Gateway,
	output: Output,
	types: Types,
	constants: Constants,
	state: State,
	hooks: Hooks,
	effects: Effects,
	function: FunctionArtifact,
	tests: Tests,
	slab: Slab,
};

/**
 * One artifact of the blueprint kit, picked by its asset key. These are prototypes built
 * from primitives so the information design can be judged; a supplied GLB per key replaces
 * them without code changes elsewhere (`asset/code-atlas/blueprint/README.md`).
 */
export function Artifact({ assetKey, lit }: Readonly<{ assetKey: AssetKey; lit: boolean }>) {
	const Render = ARTIFACTS[assetKey];
	return (
		<ToneContext.Provider value={TONES[assetKey]}>
			<Render lit={lit} />
		</ToneContext.Provider>
	);
}
