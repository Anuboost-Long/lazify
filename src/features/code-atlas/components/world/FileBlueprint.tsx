import { QuadraticBezierLine } from "@react-three/drei";

import type { AssetKey } from "../../lib/blueprint-model";
import type { StructureId } from "../../lib/file-structure";
import { useAppTheme } from "../../hooks/use-app-theme";
import { Artifact, BLUEPRINT_ACCENT } from "./blueprint/Artifacts";
import { Board } from "./blueprint/Board";
import { ringPositions } from "./blueprint/layout";
import { Pad } from "./blueprint/Pad";
import { Three } from "./three-elements";

/** The artifact for each kind of thing a file holds. */
export const STRUCTURE_ASSETS: Record<StructureId, AssetKey> = {
	imports: "imports",
	types: "types",
	constants: "constants",
	state: "state",
	hooks: "hooks",
	functions: "function",
	effects: "effects",
	components: "component",
	exports: "output",
};

interface FileBlueprintProps {
	stations: { id: StructureId }[];
	selected: StructureId | null;
	hovered: StructureId | null;
	onSelect: (id: StructureId) => void;
	onHover: (id: StructureId | null) => void;
}

/**
 * One file as a blueprint: the file at the centre and an artifact for each kind of
 * thing it holds. Only kinds the file actually has get one; the outline lists every item.
 */
export function FileBlueprint({ stations, selected, hovered, onSelect, onHover }: Readonly<FileBlueprintProps>) {
	const positions = ringPositions(stations.length);
	const theme = useAppTheme();
	return (
		<Three.Group>
			<Board onGround={() => undefined} theme={theme} />
			<Pad
				theme={theme}
				assetKey="slab"
				position={[0, 0, 0]}
				lit
				onSelect={() => undefined}
				onOpen={() => undefined}
				onHover={() => undefined}
			>
				<Artifact assetKey="slab" lit />
			</Pad>
			{stations.map((station, at) => {
				const [x, , z] = positions[at];
				const lit = selected === station.id || hovered === station.id;
				return (
					<Three.Group key={station.id}>
						{selected === station.id ? (
							<QuadraticBezierLine
								start={[0, 0.9, 0]}
								end={[x, 0.9, z]}
								mid={[x / 2, 2.2, z / 2]}
								color={BLUEPRINT_ACCENT}
								lineWidth={2}
								transparent
								opacity={0.9}
							/>
						) : null}
						<Pad
				theme={theme}
							assetKey={STRUCTURE_ASSETS[station.id]}
							position={[x, 0, z]}
							lit={lit}
							onSelect={() => onSelect(station.id)}
							onOpen={() => onSelect(station.id)}
							onHover={(hovering) => onHover(hovering ? station.id : null)}
						>
							<Artifact assetKey={STRUCTURE_ASSETS[station.id]} lit={lit} />
						</Pad>
					</Three.Group>
				);
			})}
		</Three.Group>
	);
}
