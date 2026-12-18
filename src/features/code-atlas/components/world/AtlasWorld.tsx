import { Canvas, type ThreeEvent } from "@react-three/fiber";
import clsx from "clsx";
import { Suspense, useMemo, useRef, useState, type CSSProperties, type Dispatch } from "react";

import {
	buildingOf,
	FLOOR_HEIGHT,
	floorBottom,
	FLOOR_DEPTH,
	FLOOR_WIDTH,
	floorIdOf,
	floorTemplatesOf,
	type Floor,
} from "../../lib/atlas-building";
import { useAppTheme } from "../../hooks/use-app-theme";
import { blueprintFirst } from "../../lib/atlas-flags";
import type { AtlasIndex } from "../../lib/atlas-graph";
import { DISTRICT_STYLES, positionOf, type Vec3, type WorldLayout } from "../../lib/atlas-layout";
import type { AtlasAction, AtlasView } from "../../lib/atlas-navigation";
import { blueprintOf, itemIdOf, type BlueprintItem } from "../../lib/blueprint-model";
import type { StructureId } from "../../lib/file-structure";
import { Backdrop } from "./blueprint/Backdrop";
import { SceneSky } from "./SceneSky";
import { ringPositions } from "./blueprint/layout";
import { TONES } from "./blueprint/tones";
import { BlueprintScene } from "./BlueprintScene";
import { BuildingScene } from "./BuildingScene";
import { CameraRig, type CameraViewport } from "./CameraRig";
import { DistrictRoads, JourneyPath, journeyHops } from "./Conduits";
import { DistrictBlueprint, FOLDER_TOP } from "./DistrictBlueprint";
import { DistrictSite } from "./DistrictSite";
import { FileBlueprint, STRUCTURE_ASSETS } from "./FileBlueprint";
import { PLATE_TOP } from "./FileTower";
import { NeonBloom } from "./NeonBloom";
import { NightCity } from "./NightCity";
import { RenderBudget } from "./RenderBudget";
import { LabelProjector, registerLabel } from "./SceneLabels";
import { Three } from "./three-elements";
import { WorldPlatform } from "./WorldPlatform";

/** The selected floor's accent, the same lavender the tower lights it with. */
const FLOOR_ACCENT = "#a78bfa";

/** Further than this between press and release is a pan, not a click. */
const CLICK_SLOP = 5;

interface WorldLabel {
	id: string;
	position: Vec3;
	color: string;
	selected: boolean;
	title: string;
	icon?: string;
	caption?: string;
	/** What wins when labels overlap: the selection first, then the bigger folders. */
	priority?: number;
}

/** One label button on a blueprint board: an item of the scope, or a kind of thing in a file. */
interface BoardChip {
	id: string;
	title: string;
	caption: string;
	/** The colour of what the chip names, the same as its pad's. */
	tone: string;
	position: Vec3;
	selected: boolean;
	onSelect: () => void;
	onOpen?: () => void;
	onHover: (hovering: boolean) => void;
}

const BLUEPRINT = blueprintFirst();
/** How far the camera may pan from the centre of a blueprint board. */
const BOARD_BOUNDS = 24;

export interface StudioScene {
	fileName: string;
	stations: { id: StructureId; title: string; caption: string }[];
	selected: StructureId | null;
	onSelect: (id: StructureId) => void;
}

interface AtlasWorldProps {
	index: AtlasIndex;
	layout: WorldLayout;
	view: AtlasView;
	dispatch: Dispatch<AtlasAction>;
	hoveredId: string | null;
	onHover: (id: string | null) => void;
	showAllLinks: boolean;
	reducedMotion: boolean;
	onViewport: (viewport: CameraViewport) => void;
	/** Translated caption under a district label, e.g. "8 files". */
	districtCaption: (districtId: string) => string;
	/** Translated label of the lobby, which stands for the folder's own files. */
	allFilesLabel: string;
	floorTitle: (floor: Floor) => string;
	/** Set while a file is open as a blueprint: the world then shows that file instead of the building. */
	studio: StudioScene | null;
	/** Blueprint-first: what an item is called, and its short line (counts, and whether it's a folder or a collection). */
	itemTitle: (item: BlueprintItem) => string;
	itemCaption: (item: BlueprintItem) => string;
	/** The name on the core of the project or folder blueprint. */
	coreLabel: string;
	filesCaption: (count: number) => string;
	journeyLabel: string;
}

export function AtlasWorld({
	index,
	layout,
	view,
	dispatch,
	hoveredId,
	onHover,
	showAllLinks,
	reducedMotion,
	onViewport,
	districtCaption,
	allFilesLabel,
	floorTitle,
	studio,
	itemTitle,
	itemCaption,
	coreLabel,
	filesCaption,
	journeyLabel,
}: Readonly<AtlasWorldProps>) {
	const pressedAt = useRef<{ x: number; y: number } | null>(null);
	const [labelElements] = useState(() => new Map<string, HTMLElement>());
	/** The colour of the district a node belongs to, so a folder or a gate matches its district. */
	const colorOf = (id: string) => {
		const role = index.districtOf(id)?.role;
		return role ? DISTRICT_STYLES[role].color : "#94a3b8";
	};
	/** Clicks only: a press that turned into a pan does nothing. */
	const onClick = (action: AtlasAction) => (event: ThreeEvent<MouseEvent>) => {
		event.stopPropagation();
		if (event.delta <= CLICK_SLOP) dispatch(action);
	};
	const press = (id: string) => onClick({ type: "select", id });
	const onGround = onClick({ type: "select", id: view.sceneId });
	const open = (id: string) => (event: ThreeEvent<MouseEvent>) => {
		event.stopPropagation();
		dispatch({ type: "open", id });
	};
	const hover = (id: string) => (hovering: boolean) => onHover(hovering ? id : null);

	const focusDistrict = view.selectedId ? (index.districtOf(view.selectedId)?.nodeId ?? null) : null;
	// A folder is shown as a building; a journey needs the blueprint, where its hops have places to stand.
	const blueprint = view.sceneId && view.journeyId ? layout.blueprint(view.sceneId) : undefined;
	const buildingId = view.sceneId && !view.journeyId ? view.sceneId : null;
	const building = useMemo(
		() => (buildingId && !studio && !BLUEPRINT ? buildingOf(index, buildingId) : null),
		[index, buildingId, studio],
	);
	const scope = useMemo(
		() => (BLUEPRINT && !view.journeyId && !studio ? blueprintOf(index, view.sceneId) : null),
		[index, view.sceneId, view.journeyId, studio],
	);
	const activeItemId = scope ? itemIdOf(index, scope, view.selectedId) : null;
	const [hoveredStation, setHoveredStation] = useState<StructureId | null>(null);
	const stationSpots = studio ? ringPositions(studio.stations.length) : [];
	const itemSpots = scope ? ringPositions(scope.items.length) : [];
	const templates = useMemo(
		() => (buildingId && building ? floorTemplatesOf(buildingId, building.floors.length) : []),
		[buildingId, building],
	);
	const activeFloorId = building ? floorIdOf(index, building, view.selectedId) : null;
	const towers = blueprint?.towers ?? [];
	const reach = blueprint ? blueprint.bounds * 1.6 : layout.bounds;
	const busyness = blueprint ? towers.length : index.graph.districts.length;
	const towerColor = colorOf(view.sceneId ?? "");
	const sceneRole = view.sceneId ? index.districtOf(view.sceneId)?.role : undefined;
	const inScene = (nodeId: string) => !view.sceneId || index.childUnder(nodeId, view.sceneId) !== null;
	// Inside a blueprint only the selection's links are drawn, and only the gates they lead to stand.
	const sceneLinks = view.sceneId ? index.sceneLinks(view.sceneId) : [];
	const shownLinks = showAllLinks
		? sceneLinks
		: sceneLinks.filter((link) => link.from === view.selectedId || link.to === view.selectedId);
	const hops = journeyHops(
		view.journeyId ? index.journeySteps(view.journeyId) : [],
		(nodeId) => positionOf(index, layout, nodeId, view.sceneId),
		(step) => inScene(step.from.id) || inScene(step.to.id),
	);

	const openGates = new Set(
		[
			...shownLinks.flatMap((link) => [link.from, link.to]),
			...hops.flatMap((hop) => [hop.step.from.id, hop.step.to.id]),
		].filter((id) => blueprint?.gates.has(id)),
	);
	const sceneParent = view.sceneId ? index.node(view.sceneId)?.parentId : null;

	// Far away only districts are named; inside one, its folders and files are.
	const labels: WorldLabel[] = [
		...index.graph.districts.flatMap((district) => {
			const center = layout.districts.get(district.nodeId);
			const node = index.node(district.nodeId);
			if (!center || !node || view.sceneId || BLUEPRINT) return [];
			const style = DISTRICT_STYLES[district.role];
			return [
				{
					id: district.nodeId,
					position: [center[0], 12, center[2]] as Vec3,
					color: style.color,
					selected: view.selectedId === district.nodeId,
					title: node.name,
					icon: style.icon,
					caption: districtCaption(district.nodeId),
					priority: view.selectedId === district.nodeId ? Infinity : index.filesIn(district.nodeId).length,
				},
			];
		}),
		...towers.map((tower) => ({
			id: tower.id,
			position: [
				tower.position[0],
				(tower.folder ? FOLDER_TOP : PLATE_TOP + tower.height) + 1.1,
				tower.position[2],
			] as Vec3,
			color: towerColor,
			selected: view.selectedId === tower.id,
			title: tower.file?.name ?? tower.folder?.name ?? "",
			icon: tower.folder && sceneRole ? DISTRICT_STYLES[sceneRole].icon : undefined,
			caption: tower.folder ? districtCaption(tower.folder.id) : undefined,
			priority: view.selectedId === tower.id ? Infinity : tower.footprint,
		})),
		...(buildingId && building
			? [
					{
						id: `roof:${buildingId}`,
						position: [0, building.height + 2.2, 0] as Vec3,
						color: towerColor,
						selected: view.selectedId === buildingId,
						title: index.node(buildingId)?.name ?? "",
						icon: sceneRole ? DISTRICT_STYLES[sceneRole].icon : undefined,
						caption: districtCaption(buildingId),
					},
				]
			: []),
		...[...(blueprint?.gates ?? [])]
			.filter(([id]) => openGates.has(id))
			.map(([id, position]) => {
				const role = index.districtOf(id)?.role;
				return {
					id: `gate:${id}`,
					position: [position[0], 4.2, position[2]] as Vec3,
					color: colorOf(id),
					selected: hoveredId === id,
					title: `${id === sceneParent ? "↑" : "→"} ${index.node(id)?.name ?? ""}`,
					icon: role && DISTRICT_STYLES[role].icon,
				};
			}),
	];
	const floorChips =
		buildingId && building
			? [
					{
						id: buildingId,
						level: 0,
						title: allFilesLabel,
						caption: districtCaption(buildingId),
						bottom: 0,
						height: 0,
					},
					...building.floors.map((floor) => ({
						id: floor.id,
						level: floor.level,
						title: floorTitle(floor),
						caption: filesCaption(floor.fileIds.length),
						bottom: floorBottom(floor.level),
						height: FLOOR_HEIGHT,
					})),
				]
			: [];
	const chipAnchor = (chip: (typeof floorChips)[number]): Vec3 => [
		-FLOOR_WIDTH / 2 - 0.3,
		chip.level === 0 ? 1.3 : chip.bottom + chip.height / 2,
		FLOOR_DEPTH / 2 + 0.3,
	];
	const boardChips: BoardChip[] = studio
		? studio.stations.map((station, at) => ({
				id: `station:${station.id}`,
				title: station.title,
				caption: station.caption,
				tone: TONES[STRUCTURE_ASSETS[station.id]],
				position: [stationSpots[at][0], 3.6, stationSpots[at][2]] as Vec3,
				selected: studio.selected === station.id,
				onSelect: () => studio.onSelect(station.id),
				onHover: (hovering) => setHoveredStation(hovering ? station.id : null),
			}))
		: (scope?.items ?? []).map((item, at) => ({
				id: `item:${item.id}`,
				title: itemTitle(item),
				caption: itemCaption(item),
				tone: TONES[item.assetKey],
				position: [itemSpots[at][0], 3.6, itemSpots[at][2]] as Vec3,
				selected: activeItemId === item.id,
				onSelect: () => dispatch({ type: "select", id: item.id }),
				onOpen: () => dispatch({ type: "open", id: item.id }),
				onHover: (hovering) => onHover(hovering ? item.id : null),
			}));
	const hasBoard = Boolean(studio || scope);
	const appTheme = useAppTheme();
	/** Only the blueprint boards have a light look; the city and the cut-away building stay night scenes. */
	const sceneTheme = hasBoard || blueprint ? appTheme : "dark";
	const anchors = [
		...boardChips.map((chip) => ({ id: chip.id, position: chip.position })),
		...(hasBoard ? [{ id: "board:core", position: [0, 4.9, 0] as Vec3 }] : []),
		...labels.map(({ id, position, priority }) => ({ id, position, priority })),
		...floorChips.map((chip) => ({ id: `floor:${chip.id}`, position: chipAnchor(chip) })),
		...hops.map((hop) => ({ id: `step:${hop.at}`, position: hop.badge })),
	];

	return (
		<div className="relative h-full w-full">
			<Canvas
				shadows
				dpr={hasBoard ? [1, 2] : 1}
				frameloop="demand"
				gl={{ antialias: true, powerPreference: "high-performance" }}
				onCreated={({ gl }) => {
					gl.toneMappingExposure = 1.05;
				}}
				onPointerDown={(event) => {
					pressedAt.current = { x: event.clientX, y: event.clientY };
				}}
				onPointerMissed={(event) => {
					const from = pressedAt.current;
					if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > CLICK_SLOP) return;
					dispatch({ type: "select", id: view.sceneId });
				}}
			>
				<CameraRig
					command={view.camera}
					scene={studio ? "studio" : (view.sceneId ?? "world")}
					bounds={hasBoard ? BOARD_BOUNDS : building ? 16 : (blueprint?.bounds ?? layout.bounds)}
					reducedMotion={reducedMotion}
					lowAngle={Boolean(building)}
					onViewport={onViewport}
				/>

				<SceneSky theme={sceneTheme} />
				<Three.HemisphereLight
					args={
						sceneTheme === "light"
							? ["#ffffff", "#a9b6cf", 2.6]
							: [building || hasBoard ? "#dfe3ee" : "#a0ceff", "#141222", 2.2]
					}
				/>
				<Three.AmbientLight color="#34455c" intensity={0.55} />
				<Three.DirectionalLight
					color="#c2d9ff"
					intensity={3}
					position={[-21, 45, 30]}
					castShadow
					shadow-mapSize={[1024, 1024]}
					shadow-camera-left={-40}
					shadow-camera-right={40}
					shadow-camera-top={40}
					shadow-camera-bottom={-40}
					shadow-normalBias={0.03}
				/>

				{hasBoard ? <Backdrop animate={!reducedMotion} theme={sceneTheme} /> : null}
				{hasBoard || building ? null : <NightCity reach={reach} busyness={busyness} animate={!reducedMotion} />}

				{blueprint && view.sceneId ? (
					<>
						<DistrictBlueprint
							blueprint={blueprint}
							color={towerColor}
							style={sceneRole ? DISTRICT_STYLES[sceneRole] : DISTRICT_STYLES.unknown}
							links={shownLinks}
							openGates={openGates}
							selectedId={view.selectedId}
							hoveredId={hoveredId}
							colorOf={colorOf}
							press={press}
							open={open}
							hover={hover}
							onGround={onGround}
						/>
					</>
				) : studio ? (
					<Suspense fallback={null}>
						<FileBlueprint
							stations={studio.stations}
							selected={studio.selected}
							hovered={hoveredStation}
							onSelect={studio.onSelect}
							onHover={setHoveredStation}
						/>
					</Suspense>
				) : scope ? (
					<Suspense fallback={null}>
						<BlueprintScene
							scene={scope}
							selectedId={activeItemId}
							hoveredId={hoveredId}
							onSelect={(id) => dispatch({ type: "select", id })}
							onOpen={(item) => dispatch({ type: "open", id: item.id })}
							onHover={onHover}
							onGround={onGround}
						/>
					</Suspense>
				) : buildingId && building ? (
					<Suspense fallback={null}>
						<BuildingScene
							building={building}
							templates={templates}
							activeFloorId={activeFloorId}
							hoveredId={hoveredId}
							press={press}
							open={open}
							hover={hover}
							onGround={onGround}
						/>
					</Suspense>
				) : (
					<>
						<WorldPlatform bounds={layout.bounds} onGround={onGround} />
						<Suspense fallback={null}>
							{index.graph.districts.map((district) => {
								const center = layout.districts.get(district.nodeId);
								if (!center) return null;
								return (
									<DistrictSite
										key={district.nodeId}
										center={center}
										style={DISTRICT_STYLES[district.role]}
										selected={view.selectedId === district.nodeId}
										hovered={hoveredId === district.nodeId}
										onPress={press(district.nodeId)}
										onOpen={open(district.nodeId)}
										onHover={hover(district.nodeId)}
									/>
								);
							})}
						</Suspense>
						<DistrictRoads
							links={index.districtLinks}
							layout={layout}
							focusId={view.journeyId ? null : focusDistrict}
							showAll={showAllLinks}
							colorOf={colorOf}
						/>
					</>
				)}

				{hops.length ? <JourneyPath hops={hops} active={view.step} animate={!reducedMotion} /> : null}

				<LabelProjector anchors={anchors} elements={labelElements} />
				{building || hasBoard ? null : <NeonBloom />}
				<RenderBudget animate={!reducedMotion && !building} sceneKey={studio ? "studio" : (view.sceneId ?? "world")} />
			</Canvas>

			<div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
				{labels.map((label) => (
					<div
						key={label.id}
						ref={registerLabel(labelElements, label.id)}
						style={{ "--label": label.color, visibility: "hidden" } as CSSProperties}
						className={clsx(
							"absolute left-0 top-0 whitespace-nowrap rounded-md border bg-bg/90 text-text shadow-lg",
							label.icon ? "px-2.5 py-1.5 text-xs font-semibold" : "px-1.5 py-0.5 text-[11px] font-medium",
							!label.icon && !label.selected && "max-w-40 truncate",
							label.selected ? "border-(--label) bg-bg ring-1 ring-(--label)" : "border-(--label)/60",
						)}
					>
						{label.icon ? <span className="mr-1.5 text-(--label)">{label.icon}</span> : null}
						{label.title}
						{label.caption ? (
							<span className="mt-0.5 block text-[10px] font-normal text-muted">{label.caption}</span>
						) : null}
					</div>
				))}
			</div>

			{floorChips.length ? (
				<ol className="pointer-events-none absolute inset-0 overflow-hidden">
					{floorChips.map((chip) => {
						const active = chip.id === buildingId ? view.selectedId === buildingId : activeFloorId === chip.id;
						return (
							<li
								key={chip.id}
								ref={registerLabel(labelElements, `floor:${chip.id}`)}
								style={{ visibility: "hidden", "--label": FLOOR_ACCENT } as CSSProperties}
								className="absolute left-0 top-0"
							>
								<button
									type="button"
									onClick={() => dispatch({ type: "select", id: chip.id })}
									onDoubleClick={() => dispatch({ type: "open", id: chip.id })}
									onPointerEnter={() => onHover(chip.id)}
									onPointerLeave={() => onHover(null)}
									aria-pressed={active}
									className={clsx(
										"pointer-events-auto flex -translate-x-full items-center gap-2 whitespace-nowrap rounded-md border px-2 text-left text-text shadow-lg",
										"focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--label)",
										"py-1 text-[11px]",
										active
											? "border-(--label) bg-bg ring-1 ring-(--label)"
											: "border-(--label)/45 bg-bg/90 hover:border-(--label)",
									)}
								>
									<span className="font-mono text-[10px] font-semibold text-(--label)">
										{chip.level === 0 ? "G" : `F${chip.level}`}
									</span>
									<span className="max-w-32 truncate font-medium">{chip.title}</span>
									<span className="text-[10px] text-muted">{chip.caption}</span>
								</button>
							</li>
						);
					})}
				</ol>
			) : null}

			{hasBoard ? (
				<>
					<div
						ref={registerLabel(labelElements, "board:core")}
						style={{ visibility: "hidden", "--label": FLOOR_ACCENT } as CSSProperties}
						className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-md border border-(--label) bg-bg px-3 py-1.5 text-xs font-semibold text-text shadow-lg"
					>
						{studio ? studio.fileName : coreLabel}
					</div>
					<ol className="pointer-events-none absolute inset-0 overflow-hidden">
						{boardChips.map((chip) => (
							<li
								key={chip.id}
								ref={registerLabel(labelElements, chip.id)}
								style={{ visibility: "hidden", "--label": chip.tone } as CSSProperties}
								className="absolute left-0 top-0"
							>
								<button
									type="button"
									onClick={chip.onSelect}
									onDoubleClick={chip.onOpen}
									onPointerEnter={() => chip.onHover(true)}
									onPointerLeave={() => chip.onHover(false)}
									aria-pressed={chip.selected}
									className={clsx(
										"pointer-events-auto flex -translate-y-full flex-col items-start whitespace-nowrap rounded-md border px-2.5 py-1 text-left text-text shadow-lg",
										"focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--label)",
										chip.selected
											? "border-(--label) bg-bg ring-1 ring-(--label)"
											: "border-(--label)/45 bg-bg/90 hover:border-(--label)",
									)}
								>
									<span className="text-xs font-semibold">{chip.title}</span>
									<span className="text-[10px] text-muted">{chip.caption}</span>
								</button>
							</li>
						))}
					</ol>
				</>
			) : null}

			{hops.length ? (
				<ol aria-label={journeyLabel} className="pointer-events-none absolute inset-0 overflow-hidden">
					{hops.map(({ step, at }) => (
						<li
							key={step.edge.id}
							ref={registerLabel(labelElements, `step:${at}`)}
							style={{ visibility: "hidden" }}
							className="absolute left-0 top-0"
						>
							<button
								type="button"
								onClick={() => dispatch({ type: "step", to: at })}
								aria-label={`${at + 1}. ${step.from.name} → ${step.to.name}`}
								aria-current={at === view.step ? "step" : undefined}
								className={clsx(
									"pointer-events-auto flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 text-[11px] font-bold shadow-lg",
									"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-300",
									at === view.step
										? "border-fuchsia-300 bg-fuchsia-500 text-white"
										: "border-accent/70 bg-bg/90 text-accent hover:bg-soft",
								)}
							>
								{at + 1}
							</button>
						</li>
					))}
				</ol>
			) : null}
		</div>
	);
}
