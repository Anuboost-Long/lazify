import { QuadraticBezierLine } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import clsx from "clsx";
import { useEffect, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Color, Fog } from "three";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { useAppTheme, type AppTheme } from "../../hooks/use-app-theme";
import { useReducedMotion } from "../../hooks/use-reduced-motion";
import type { Vec3 } from "../../lib/atlas-layout";
import { BLUEPRINT_SPAN, type CameraCommand } from "../../lib/atlas-navigation";
import { ASSET_OF, type SceneItem, type SceneStage } from "../../lib/screens-scene";
import { Bloom } from "../world/Bloom";
import { Artifact } from "../world/blueprint/Artifacts";
import { Backdrop } from "../world/blueprint/Backdrop";
import { Board } from "../world/blueprint/Board";
import { BoardProps } from "../world/blueprint/BoardProps";
import { ringPositions } from "../world/blueprint/layout";
import { Pad } from "../world/blueprint/Pad";
import { TONES } from "../world/blueprint/tones";
import { CameraRig } from "../world/CameraRig";
import { RenderBudget } from "../world/RenderBudget";
import { LabelProjector, registerLabel } from "../world/SceneLabels";
import { Three } from "../world/three-elements";
import { hostLabel } from "./host-label";

const T = translation.CodeAtlas;

/** How far the camera may pan from the centre of the board. */
const BOARD_BOUNDS = 24;
const LABEL_HEIGHT = 3.6;
const SKY = {
	dark: { background: "#07101e", fog: "#08111f" },
	light: { background: "#eef2f9", fog: "#eef2f9" },
} as const;
const CAMERA: CameraCommand = { nonce: 0, kind: "fly", target: [0, 0, 0], span: BLUEPRINT_SPAN };

interface ScreensSceneProps {
	stage: SceneStage;
	/** The name on the core of the board. */
	coreLabel: string;
	/** What Back returns to, or null at the top. */
	backLabel: string | null;
	onBack: () => void;
	/** Turns the page of pads by this many pages. */
	onPage: (by: number) => void;
	/** Steps through the open group's screens while one is open; null when there is nothing to step to. */
	stepper: { position: number; total: number; onPrevious: () => void; onNext: () => void } | null;
	onPick: (item: SceneItem) => void;
	onOpenSource: (path: string, line: number) => void;
}

function centerIdOf(stage: SceneStage) {
	if (stage.stage === "reach") return stage.foundation.screen.id;
	return stage.stage === "screens" ? stage.group.key : "core";
}

/** Choosing a call opens its source; choosing a group or a screen goes one level in. */
function useChoose({ onPick, onOpenSource }: Readonly<Pick<ScreensSceneProps, "onPick" | "onOpenSource">>) {
	return (item: SceneItem) => (item.kind === "call" ? onOpenSource(item.at.path, item.at.line) : onPick(item));
}

/** The scene's backdrop and fog follow the app's theme, which the canvas can't read from CSS. */
function SceneSky({ theme }: Readonly<{ theme: AppTheme }>) {
	const scene = useThree((state) => state.scene);
	const invalidate = useThree((state) => state.invalidate);
	useEffect(() => {
		scene.background = new Color(SKY[theme].background);
		scene.fog = new Fog(SKY[theme].fog, 120, 270);
		invalidate();
	}, [scene, theme, invalidate]);
	return null;
}

/**
 * The Screens lens as a blueprint board: route groups, then one group's screens,
 * then one screen with the API calls it reaches drawn as links. It adds no data of
 * its own; every pad is a row the lens model already lists.
 */
export function ScreensScene(props: Readonly<ScreensSceneProps>) {
	const { stage, coreLabel, backLabel, onBack, onPage, stepper } = props;
	const { t } = useTranslation();
	const reducedMotion = useReducedMotion();
	const theme = useAppTheme();
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [bloom, setBloom] = useState(true);
	const [labelElements] = useState(() => new Map<string, HTMLElement>());
	const choose = useChoose(props);

	const spots = ringPositions(stage.items.length);
	const centerId = centerIdOf(stage);
	const centerAsset = stage.stage === "reach" ? "component" : "core";
	const centerTitle = stage.stage === "reach" ? stage.foundation.screen.name : coreLabel;
	const anchors = [
		{ id: "scene:core", position: [0, 4.9, 0] as Vec3 },
		...spots.map((spot, at) => ({ id: stage.items[at].id, position: [spot[0], LABEL_HEIGHT, spot[2]] as Vec3 })),
	];

	return (
		<div className="relative h-full min-h-0 w-full overflow-hidden rounded-xl border border-border bg-soft">
			<Canvas
				shadows
				dpr={[1, 2]}
				frameloop="demand"
				gl={{ antialias: true, powerPreference: "high-performance" }}
				onCreated={({ gl }) => {
					gl.toneMappingExposure = 1.05;
				}}
			>
				<CameraRig
					command={CAMERA}
					scene={stage.stage + centerId}
					bounds={BOARD_BOUNDS}
					reducedMotion={reducedMotion}
					lowAngle={false}
					fitOnResize
					onViewport={() => undefined}
				/>
				<SceneSky theme={theme} />
				<Three.HemisphereLight args={theme === "light" ? ["#ffffff", "#a9b6cf", 2.6] : ["#dfe3ee", "#141222", 2.2]} />
				<Three.AmbientLight color="#34455c" intensity={0.55} />
				<Three.DirectionalLight color="#c2d9ff" intensity={3} position={[-21, 45, 30]} />
				<Backdrop animate={!reducedMotion} theme={theme} />
				<Board onGround={() => undefined} theme={theme} />
				<BoardProps theme={theme} />
				{bloom && theme === "dark" ? <Bloom onTooSlow={() => setBloom(false)} /> : null}

				<Pad
					assetKey={centerAsset}
					theme={theme}
					position={[0, 0, 0]}
					lit={stage.stage === "reach"}
					onSelect={() => undefined}
					onOpen={() => undefined}
					onHover={() => undefined}
				>
					<Artifact assetKey={centerAsset} lit={stage.stage === "reach"} />
				</Pad>

				{stage.items.map((item, at) => {
					const [x, , z] = spots[at];
					const lit = hoveredId === item.id;
					const inferred = item.kind === "call" && item.confidence === "inferred";
					return (
						<Three.Group key={item.id}>
							{item.kind === "call" ? (
								<QuadraticBezierLine
									start={[0, 0.9, 0]}
									end={[x, 0.9, z]}
									mid={[x / 2, 2.2, z / 2]}
									color={TONES.gateway}
									dashed={inferred}
									dashSize={0.6}
									gapSize={0.4}
									lineWidth={lit ? 2.5 : 1.5}
									transparent
									opacity={0.85}
								/>
							) : null}
							<Pad
								assetKey={ASSET_OF[item.kind]}
								theme={theme}
								position={[x, 0, z]}
								lit={lit}
								onSelect={() => choose(item)}
								onOpen={() => choose(item)}
								onHover={(hovering) => setHoveredId(hovering ? item.id : null)}
							>
								<Artifact assetKey={ASSET_OF[item.kind]} lit={lit} />
							</Pad>
						</Three.Group>
					);
				})}

				<LabelProjector anchors={anchors} elements={labelElements} />
				<RenderBudget animate={!reducedMotion} sceneKey={stage.stage + centerId} />
			</Canvas>

			<div
				ref={registerLabel(labelElements, "scene:core")}
				style={{ visibility: "hidden", "--label": TONES[centerAsset] } as CSSProperties}
				className="pointer-events-none absolute left-0 top-0 max-w-64 truncate whitespace-nowrap rounded-md border border-(--label) bg-bg px-3 py-1.5 font-mono text-xs font-semibold text-text shadow-lg"
			>
				{centerTitle}
			</div>
			<ol aria-label={t(T.SceneRegion)} className="pointer-events-none absolute inset-0 overflow-hidden">
				{stage.items.map((item) => (
					<li
						key={item.id}
						ref={registerLabel(labelElements, item.id)}
						style={{ visibility: "hidden", "--label": TONES[ASSET_OF[item.kind]] } as CSSProperties}
						className="absolute left-0 top-0"
					>
						<ItemChip
							item={item}
							lit={hoveredId === item.id}
							onChoose={() => choose(item)}
							onHover={(hovering) => setHoveredId(hovering ? item.id : null)}
						/>
					</li>
				))}
			</ol>

			<ColourKey kinds={[...new Set(stage.items.map((item) => item.kind))]} />
			<div className="absolute left-3 top-3 z-20 flex items-center gap-2">
				{backLabel ? (
					<button type="button" onClick={onBack} className={clsx(CONTROL, "gap-1.5 px-2.5")}>
						<UiIcon name="arrow-left" className="h-3.5 w-3.5" />
						{t(T.BackTo, { name: backLabel })}
					</button>
				) : null}
				{stepper ? (
					<Stepper
						label={t(T.ScenePosition, { position: stepper.position, total: stepper.total })}
						previous={t(T.ScenePreviousScreen)}
						next={t(T.SceneNextScreen)}
						onPrevious={stepper.onPrevious}
						onNext={stepper.onNext}
					/>
				) : null}
			</div>
			{stage.page.count > 1 ? (
				<div className="absolute bottom-3 left-3 z-20">
					<Stepper
						label={t(T.SceneRange, { from: stage.page.from, to: stage.page.to, total: stage.page.total })}
						previous={t(T.ScenePreviousPage)}
						next={t(T.SceneNextPage)}
						onPrevious={stage.page.index > 0 ? () => onPage(-1) : undefined}
						onNext={stage.page.index < stage.page.count - 1 ? () => onPage(1) : undefined}
					/>
				</div>
			) : null}
		</div>
	);
}

const CONTROL =
	"flex h-8 items-center rounded-md border border-border bg-bg/85 text-xs font-medium text-text hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 disabled:hover:bg-bg/85";

interface StepperProps {
	label: string;
	previous: string;
	next: string;
	/** Missing when there is nowhere to go that way. */
	onPrevious?: () => void;
	onNext?: () => void;
}

/** Back and forward through a set, with where you are between them. */
function Stepper({ label, previous, next, onPrevious, onNext }: Readonly<StepperProps>) {
	return (
		<div className="flex items-center gap-1">
			<button
				type="button"
				onClick={onPrevious}
				disabled={!onPrevious}
				aria-label={previous}
				className={clsx(CONTROL, "w-8 justify-center")}
			>
				<UiIcon name="arrow-left" className="h-3.5 w-3.5" />
			</button>
			<span className="min-w-20 rounded-md bg-bg/85 px-2 py-1.5 text-center text-[11px] tabular-nums text-muted">
				{label}
			</span>
			<button
				type="button"
				onClick={onNext}
				disabled={!onNext}
				aria-label={next}
				className={clsx(CONTROL, "w-8 justify-center")}
			>
				<UiIcon name="arrow-right" className="h-3.5 w-3.5" />
			</button>
		</div>
	);
}

const KIND_LABELS: Record<SceneItem["kind"], string> = {
	group: T.SceneKindGroup,
	screen: T.LensScreens,
	call: T.SectionApiCalls,
};

/** What each colour on the board stands for, for the kinds on show. Colour is a second cue; every pad has its own shape and label. */
function ColourKey({ kinds }: Readonly<{ kinds: SceneItem["kind"][] }>) {
	const { t } = useTranslation();
	return (
		<ul
			aria-label={t(T.SceneLegend)}
			className="pointer-events-none absolute bottom-3 right-3 z-20 flex gap-3 rounded-md bg-bg/85 px-2.5 py-1.5 text-[11px] text-muted"
		>
			{kinds.map((kind) => (
				<li key={kind} className="flex items-center gap-1.5">
					<span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: TONES[ASSET_OF[kind]] }} />
					{t(KIND_LABELS[kind])}
				</li>
			))}
		</ul>
	);
}

interface ItemChipProps {
	item: SceneItem;
	lit: boolean;
	onChoose: () => void;
	onHover: (hovering: boolean) => void;
}

function ItemChip({ item, lit, onChoose, onHover }: Readonly<ItemChipProps>) {
	const { t } = useTranslation();
	const caption = captionOf(item, t);
	return (
		<button
			type="button"
			onClick={onChoose}
			onPointerEnter={() => onHover(true)}
			onPointerLeave={() => onHover(false)}
			onFocus={() => onHover(true)}
			onBlur={() => onHover(false)}
			aria-label={item.kind === "call" ? `${t(T.OpenSource)}: ${item.title}` : undefined}
			className={clsx(
				"pointer-events-none flex max-w-48 -translate-y-full flex-col items-start rounded-md border px-2.5 py-1 text-left text-text shadow-lg",
				"focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--label)",
				lit ? "border-(--label) bg-bg ring-1 ring-(--label)" : "border-(--label)/45 bg-bg/90",
			)}
		>
			<span className="w-full truncate font-mono text-xs font-semibold">{item.title}</span>
			<span className="w-full truncate text-[10px] text-muted">{caption}</span>
		</button>
	);
}

function captionOf(item: SceneItem, t: (key: string, options?: Record<string, unknown>) => string) {
	switch (item.kind) {
		case "group":
			return t(T.CallersCount, { count: item.count });
		case "screen":
			return t(T.CallsCount, { count: item.calls });
		case "call":
			return hostLabel(item.host, t);
	}
}
