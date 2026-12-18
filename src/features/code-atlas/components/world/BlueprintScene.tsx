import { QuadraticBezierLine } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";

import { useAppTheme } from "../../hooks/use-app-theme";
import type { BlueprintItem, BlueprintScene as Scene } from "../../lib/blueprint-model";
import { Artifact, BLUEPRINT_ACCENT } from "./blueprint/Artifacts";
import { Board } from "./blueprint/Board";
import { ringPositions } from "./blueprint/layout";
import { Pad } from "./blueprint/Pad";
import { Three } from "./three-elements";

interface BlueprintSceneProps {
	scene: Scene;
	/** The item holding the selection; none when the whole scope is selected. */
	selectedId: string | null;
	hoveredId: string | null;
	onSelect: (id: string) => void;
	onOpen: (item: BlueprintItem) => void;
	onHover: (id: string | null) => void;
	onGround: (event: ThreeEvent<MouseEvent>) => void;
}

/**
 * A project root or one folder as a blueprint: the scope's core at the centre and a
 * bounded set of artifacts around it, one per real folder, file or virtual group.
 */
export function BlueprintScene({
	scene,
	selectedId,
	hoveredId,
	onSelect,
	onOpen,
	onHover,
	onGround,
}: Readonly<BlueprintSceneProps>) {
	const positions = ringPositions(scene.items.length);
	const theme = useAppTheme();
	return (
		<Three.Group>
			<Board onGround={onGround} theme={theme} />
			<Pad
				theme={theme}
				assetKey="core"
				position={[0, 0, 0]}
				lit={selectedId === null}
				onSelect={() => undefined}
				onOpen={() => undefined}
				onHover={() => undefined}
			>
				<Artifact assetKey="core" lit={selectedId === null} />
			</Pad>

			{scene.items.map((item, at) => {
				const [x, , z] = positions[at];
				const lit = selectedId === item.id || hoveredId === item.id;
				return (
					<Three.Group key={item.id}>
						{selectedId === item.id ? (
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
							assetKey={item.assetKey}
							position={[x, 0, z]}
							lit={lit}
							onSelect={() => onSelect(item.id)}
							onOpen={() => onOpen(item)}
							onHover={(hovering) => onHover(hovering ? item.id : null)}
						>
							<Artifact assetKey={item.assetKey} lit={lit} />
						</Pad>
					</Three.Group>
				);
			})}
		</Three.Group>
	);
}
