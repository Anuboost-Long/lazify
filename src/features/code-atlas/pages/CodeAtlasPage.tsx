import { useProgress } from "@react-three/drei";
import clsx from "clsx";
import type { TFunction } from "i18next";
import {
	lazy,
	Suspense,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type CSSProperties,
	type Dispatch,
	type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

import { PageActions } from "@/app/components/PageChrome";
import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { SegmentedTabs } from "@/shared/ui/SegmentedTabs";

import { AgentAccess } from "../components/AgentAccess";
import { AtlasExplorer } from "../components/AtlasExplorer";
import { AtlasListView } from "../components/AtlasListView";
import { AtlasMinimap } from "../components/AtlasMinimap";
import { AtlasSearch } from "../components/AtlasSearch";
import { AtlasStatusBar } from "../components/AtlasStatusBar";
import { EvidenceDock } from "../components/EvidenceDock";
import { FileStudioDetails } from "../components/FileStudioDetails";
import { FileStudioSidebar, STRUCTURE_TITLES } from "../components/FileStudioSidebar";
import { FolderPanel } from "../components/FolderPanel";
import { GroupPanel } from "../components/GroupPanel";
import { CoveragePanel } from "../components/lens/CoveragePanel";
import { LensSwitch } from "../components/lens/LensSwitch";
import { LensWorkspace } from "../components/lens/LensWorkspace";
import { ProjectSwitcher } from "../components/ProjectSwitcher";
import { RailButton, SidePanel } from "../components/SidePanel";
import { ToolsWindow } from "../components/ToolsWindow";
import type { CameraViewport } from "../components/world/CameraRig";
import { useAtlasLens } from "../hooks/use-atlas-lens";
import { useAtlasNavigation } from "../hooks/use-atlas-navigation";
import { useAtlasPanels } from "../hooks/use-atlas-panels";
import { useAtlasSource } from "../hooks/use-atlas-source";
import { useFileStudio } from "../hooks/use-file-studio";
import { useReducedMotion } from "../hooks/use-reduced-motion";
import { buildingOf, floorIdOf } from "../lib/atlas-building";
import { blueprintFirst } from "../lib/atlas-flags";
import { indexGraph, type AtlasGraph, type AtlasIndex } from "../lib/atlas-graph";
import { DISTRICT_STYLES, layoutWorld } from "../lib/atlas-layout";
import type { AtlasAction, AtlasView } from "../lib/atlas-navigation";
import { atlasSession, showAtlasGraph, subscribeAtlasSession, withAgentNotes } from "../lib/atlas-session";
import { blueprintOf, virtualItemOf, type BlueprintItem } from "../lib/blueprint-model";
import { floorTitle, itemTitle, scopeName } from "../lib/floor-title";
import { panelGroupsOf } from "../lib/panel-groups";

const T = translation.CodeAtlas;

const AtlasWorld = lazy(async () => ({ default: (await import("../components/world/AtlasWorld")).AtlasWorld }));

/** Below this window width, the explorer folds away when a building opens. */
const NARROW_STAGE = 1700;

/** The short line under an artifact's name: how many files it holds, and whether it is a real folder, a file, or a virtual collection. */
function itemCaption(item: BlueprintItem, t: TFunction) {
	if (item.kind === "file") return t(T.FileTag);
	const files = t(T.DistrictCaption, { count: item.fileIds.length });
	return `${files} · ${t(item.isVirtual ? T.CollectionTag : T.FolderTag)}`;
}

type AtlasMode = "world" | "list";

const supportsWebGL = () => Boolean(document.createElement("canvas").getContext("webgl2"));

const hudButtonClass = clsx(
	"flex h-8 w-8 items-center justify-center rounded-md border border-border bg-bg/80 text-sm text-text",
	"hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
);

function LoadingVeil() {
	const { t } = useTranslation();
	const { active } = useProgress();
	if (!active) return null;
	return (
		<div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-bg/80 text-xs text-muted">
			{t(T.LoadingWorld)}
		</div>
	);
}

/**
 * Leaves what's open in one click: a file's blueprint for its building, a folder for the
 * folder above it, or a district for the world.
 */
function BackButton({
	index,
	view,
	dispatch,
	studioReturn,
	projectName,
}: Readonly<{
	index: AtlasIndex;
	view: AtlasView;
	dispatch: Dispatch<AtlasAction>;
	/** What the blueprint returns to: the file's floor, or its folder. */
	studioReturn: string;
	projectName: string;
}>) {
	const { t } = useTranslation();
	if (!view.sceneId) return null;
	const group = blueprintFirst() ? virtualItemOf(index, view.sceneId) : undefined;
	const parent = group ? group.parentScopeId : index.node(view.sceneId)?.parentId;
	const isDistrict = index.graph.districts.some((district) => district.nodeId === view.sceneId);
	let label = t(T.BackToWorld);
	if (view.studio) label = t(T.BackTo, { name: studioReturn });
	else if (parent && (group || !isDistrict)) label = t(T.BackTo, { name: scopeName(index, parent, projectName, t) });
	return (
		<button
			type="button"
			onClick={() => dispatch({ type: view.studio ? "back" : "up" })}
			className={clsx(
				"absolute left-(--stage-left) top-3 z-20 flex h-8 items-center gap-1.5 rounded-md border border-border bg-bg/80 px-2.5 text-xs font-medium text-text",
				"hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
			)}
		>
			<UiIcon name="arrow-left" className="h-3.5 w-3.5" />
			{label}
		</button>
	);
}

function HoverCard({ index, id, lowered }: Readonly<{ index: AtlasIndex; id: string; lowered: boolean }>) {
	const { t } = useTranslation();
	const node = index.node(id);
	if (!node) return null;
	const isDistrict = node.kind === "directory";
	const { incoming, outgoing } = index.edgesOf(id);
	const fileCount = index.filesIn(id).length;

	return (
		<div
			className={clsx(
				"pointer-events-none absolute left-(--stage-left) z-20 w-64 rounded-lg border border-border bg-bg/90 px-3 py-2.5 text-text shadow-lg",
				lowered ? "top-14" : "top-3",
			)}
		>
			<p className="truncate text-xs font-semibold">{node.name}</p>
			<p className="truncate font-mono text-[11px] text-muted">{node.path}</p>
			{node.summary ? <p className="mt-1 text-[11px] text-muted">{node.summary}</p> : null}
			<p className="mt-1.5 text-[11px] text-muted">
				{isDistrict
					? t(T.FilesCount, { count: fileCount })
					: `${t(T.SymbolsCount, { count: index.children(id).length })} · ${t(T.LinksCount, { count: incoming.length + outgoing.length })}`}
			</p>
			<p className="mt-1 text-[10px] text-accent">{t(isDistrict ? T.HoverEnterDistrict : T.HoverInspectFile)}</p>
		</div>
	);
}

/** The explorer folded to a rail: the whole project, each district, each journey. */
function ExplorerRail({
	index,
	view,
	dispatch,
}: Readonly<{ index: AtlasIndex; view: AtlasView; dispatch: Dispatch<AtlasAction> }>) {
	const { t } = useTranslation();
	return (
		<>
			<RailButton side="left" label={t(T.Overview)} active={!view.sceneId} onClick={() => dispatch({ type: "world" })}>
				◎
			</RailButton>
			{index.graph.districts.map((district) => (
				<RailButton
					key={district.nodeId}
					side="left"
					label={index.node(district.nodeId)?.name ?? ""}
					color={DISTRICT_STYLES[district.role].color}
					active={view.sceneId !== null && index.districtOf(view.sceneId)?.nodeId === district.nodeId}
					onClick={() => dispatch({ type: "open", id: district.nodeId })}
				>
					{DISTRICT_STYLES[district.role].icon}
				</RailButton>
			))}
			{index.graph.journeys.length ? <div className="my-1 h-px w-6 bg-border" /> : null}
			{index.graph.journeys.map((journey) => (
				<RailButton
					key={journey.id}
					side="left"
					label={journey.title}
					color="#e879f9"
					active={view.journeyId === journey.id}
					onClick={() => dispatch({ type: "journey", id: journey.id })}
				>
					↯
				</RailButton>
			))}
		</>
	);
}

/** Focus, zoom and home, stacked in the map's corner. */
function MapControls({
	dispatch,
	zoomStep,
	focused,
	onToggleFocus,
}: Readonly<{ dispatch: Dispatch<AtlasAction>; zoomStep: number; focused: boolean; onToggleFocus: () => void }>) {
	const { t } = useTranslation();
	const focusLabel = `${t(focused ? T.ShowPanels : T.FocusMap)} (F)`;
	return (
		<div className="absolute bottom-3 right-(--stage-right) z-20 flex flex-col gap-1">
			<button
				type="button"
				aria-label={focusLabel}
				title={focusLabel}
				aria-pressed={focused}
				onClick={onToggleFocus}
				className={clsx(hudButtonClass, "mb-1.5")}
			>
				<UiIcon name={focused ? "collapse" : "expand"} className="h-3.5 w-3.5" />
			</button>
			<button
				type="button"
				aria-label={t(T.ZoomIn)}
				title={t(T.ZoomIn)}
				onClick={() => dispatch({ type: "zoom", factor: zoomStep })}
				className={hudButtonClass}
			>
				+
			</button>
			<button
				type="button"
				aria-label={t(T.ZoomOut)}
				title={t(T.ZoomOut)}
				onClick={() => dispatch({ type: "zoom", factor: 1 / zoomStep })}
				className={hudButtonClass}
			>
				−
			</button>
			<button
				type="button"
				aria-label={t(T.ResetView)}
				title={t(T.ResetView)}
				onClick={() => dispatch({ type: "world" })}
				className={hudButtonClass}
			>
				⌂
			</button>
		</div>
	);
}

interface AtlasWorkspaceProps {
	graph: AtlasGraph;
	warnings: string[];
	/** The project switcher, which sits first among the page's actions. */
	switcher: ReactNode;
	onOpenSource: (path: string, line?: number) => void;
}

/** World or list, per project, kept while the user is on another page. */
const modes = new Map<string, AtlasMode>();

/** One project's world: explorer, the 3D city or its list, the evidence dock and the breadcrumbs. */
function AtlasWorkspace({ graph, warnings, switcher, onOpenSource }: Readonly<AtlasWorkspaceProps>) {
	const { t } = useTranslation();
	useEffect(() => showAtlasGraph(graph, warnings), [graph, warnings]);
	// Agents may add notes and journeys while the map is open; they show up at once.
	const agentVersion = useSyncExternalStore(subscribeAtlasSession, () => atlasSession().version);
	const shown = useMemo(() => withAgentNotes(graph), [graph, agentVersion]);
	const index = useMemo(() => indexGraph(shown), [shown]);
	const layout = useMemo(() => layoutWorld(index), [index]);
	const worldViewpoint = useRef<CameraViewport | null>(null);
	const projectKey = graph.project.root ?? graph.project.name;
	const { view, dispatch, zoomStep } = useAtlasNavigation(index, layout, worldViewpoint, projectKey);
	const sceneOpen = useRef(false);
	sceneOpen.current = view.sceneId !== null;
	// The camera rig re-binds its controls whenever this changes, which drops a drag, so it must stay the same function.
	const rememberViewport = useCallback((next: CameraViewport) => {
		// Only the world's minimap draws the viewport; inside a building a camera move mustn't re-render the page.
		if (sceneOpen.current) return;
		setViewport(next);
		worldViewpoint.current = next;
	}, []);
	const reducedMotion = useReducedMotion();
	const [webGL] = useState(supportsWebGL);
	const [mode, setMode] = useState<AtlasMode>(() => modes.get(projectKey) ?? (webGL ? "world" : "list"));
	useEffect(() => {
		modes.set(projectKey, mode);
	}, [projectKey, mode]);
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [showAllLinks, setShowAllLinks] = useState(false);
	const [viewport, setViewport] = useState<CameraViewport | null>(null);
	const { panels, toggle, toggleFocus, focused } = useAtlasPanels();
	const inBuilding = Boolean(view.sceneId) && !view.journeyId;
	const buildingId = inBuilding ? view.sceneId : null;
	const studio = useFileStudio(index, view, graph.project.root);
	const rootGroup =
		blueprintFirst() && !view.sceneId
			? blueprintOf(index, null).items.find((item) => item.isVirtual && item.id === view.selectedId)
			: undefined;
	const studioGroups = buildingId ? panelGroupsOf(index, buildingId, graph.project.name, t) : null;
	const studioGroupId = studioGroups?.groupIdOf(view.selectedId) ?? null;
	const studioReturn =
		studioGroups?.groups.find((group) => group.id === studioGroupId)?.title ??
		scopeName(index, buildingId, graph.project.name, t);
	const wasInBuilding = useRef(false);
	useEffect(() => {
		// The building should dominate the stage: on a narrow window, entering one folds the explorer.
		if (inBuilding && !wasInBuilding.current && panels.explorer && globalThis.innerWidth < NARROW_STAGE)
			toggle("explorer");
		wasInBuilding.current = inBuilding;
	}, [inBuilding]);
	const rightPanel = inBuilding ? 24 : 20;
	const stageInsets = {
		"--stage-left": `${0.75 + (panels.explorer ? 15 : 2.75) + 0.75}rem`,
		"--stage-right": `${0.75 + (panels.dock ? rightPanel : 2.75) + 0.75}rem`,
	} as CSSProperties;
	const selected = view.selectedId ? index.node(view.selectedId) : undefined;
	const selectedDistrict = view.selectedId ? index.districtOf(view.selectedId) : undefined;
	const selectionIcon = () => {
		if (view.journeyId) return "↯";
		if (selected?.kind === "file") return <UiIcon name="page" className="h-4 w-4" />;
		return selectedDistrict ? DISTRICT_STYLES[selectedDistrict.role].icon : "◎";
	};

	return (
		<>
			<PageActions>{switcher}</PageActions>

			<ToolsWindow>
				<AtlasSearch index={index} onOpen={(id) => dispatch({ type: "open", id })} />
				<SegmentedTabs
					size="compact"
					active={mode}
					onSelect={setMode}
					tabs={[
						{ id: "world", label: T.ViewWorld },
						{ id: "list", label: T.ViewList },
					]}
				/>
				<AgentAccess />
			</ToolsWindow>

			<div className="relative flex min-h-0 flex-1">
				<SidePanel
					side="left"
					width="w-60"
					open={panels.explorer}
					title={t(studio ? T.FileStructure : T.Explorer)}
					toggleLabel={`${t(panels.explorer ? T.HideExplorer : T.ShowExplorer)}  [`}
					onToggle={() => toggle("explorer")}
					rail={<ExplorerRail index={index} view={view} dispatch={dispatch} />}
				>
					{studio ? (
						<FileStudioSidebar studio={studio} />
					) : (
						<AtlasExplorer
							index={index}
							view={view}
							dispatch={dispatch}
							showAllLinks={showAllLinks}
							onShowAllLinks={setShowAllLinks}
						/>
					)}
				</SidePanel>

				<section
					aria-label={t(T.WorldRegion)}
					style={stageInsets}
					className={clsx(
						"relative min-w-0 flex-1 overflow-hidden rounded-xl border border-border bg-bg",
						hoveredId && "cursor-pointer",
						!(mode === "world" && webGL) && "pl-(--stage-left) pr-(--stage-right)",
					)}
				>
					{mode === "world" && webGL ? (
						<>
							<Suspense fallback={null}>
								<AtlasWorld
									index={index}
									layout={layout}
									view={view}
									dispatch={dispatch}
									hoveredId={hoveredId}
									onHover={setHoveredId}
									showAllLinks={showAllLinks}
									reducedMotion={reducedMotion}
									onViewport={rememberViewport}
									districtCaption={(id) => t(T.DistrictCaption, { count: index.filesIn(id).length })}
									allFilesLabel={t(T.AllFiles)}
									floorTitle={(floor) => floorTitle(floor, t)}
									itemTitle={(item) => itemTitle(item, graph.project.name, t)}
									itemCaption={(item) => itemCaption(item, t)}
									coreLabel={scopeName(index, view.sceneId, graph.project.name, t)}
									studio={
										studio
											? {
													fileName: studio.file.name,
													stations: studio.present.map((id) => ({
														id,
														title: t(STRUCTURE_TITLES[id]),
														caption: t(T.ItemsCount, { count: studio.structure.categories[id].length }),
													})),
													selected: studio.category,
													onSelect: studio.selectCategory,
												}
											: null
									}
									filesCaption={(count) => t(T.DistrictCaption, { count })}
									journeyLabel={t(T.Journey)}
								/>
							</Suspense>
							<LoadingVeil />
							<BackButton
								index={index}
								view={view}
								dispatch={dispatch}
								studioReturn={studioReturn}
								projectName={graph.project.name}
							/>
							{hoveredId && !view.studio ? (
								<HoverCard index={index} id={hoveredId} lowered={Boolean(view.sceneId)} />
							) : null}
							{graph.project.simulated ? (
								<span className="pointer-events-none absolute right-(--stage-right) top-3 z-20 rounded-md border border-warning/40 bg-bg/80 px-2 py-1 text-[11px] font-semibold text-warning">
									{t(T.SampleData)}
								</span>
							) : null}
							<div
								className={clsx(
									"pointer-events-none absolute bottom-3 left-(--stage-left) z-20",
									blueprintFirst() && "hidden",
								)}
							>
								<AtlasMinimap
									index={index}
									layout={layout}
									viewport={view.sceneId ? null : viewport}
									selectedDistrictId={view.sceneId ? (index.districtOf(view.sceneId)?.nodeId ?? null) : null}
									onSelect={(id) => dispatch({ type: "open", id })}
									building={
										buildingId
											? {
													sceneId: buildingId,
													name: index.node(buildingId)?.name ?? "",
													building: buildingOf(index, buildingId),
													activeFloorId: floorIdOf(index, buildingOf(index, buildingId), view.selectedId),
													onSelect: (id) => dispatch({ type: "select", id }),
												}
											: null
									}
								/>
							</div>
							<MapControls dispatch={dispatch} zoomStep={zoomStep} focused={focused} onToggleFocus={toggleFocus} />
						</>
					) : (
						<>
							{webGL ? null : (
								<p className="border-b border-border bg-soft px-4 py-2 text-xs text-warning">{t(T.NoWebGL)}</p>
							)}
							<AtlasListView index={index} view={view} dispatch={dispatch} />
						</>
					)}
				</section>

				<SidePanel
					side="right"
					width={inBuilding ? "w-96" : "w-80"}
					open={panels.dock}
					title={t(T.EvidenceDock)}
					toggleLabel={`${t(panels.dock ? T.HideDetails : T.ShowDetails)}  ]`}
					onToggle={() => toggle("dock")}
					rail={
						<RailButton
							side="right"
							label={selected?.name ?? index.graph.project.name}
							color={selectedDistrict ? DISTRICT_STYLES[selectedDistrict.role].color : undefined}
							onClick={() => toggle("dock")}
						>
							{selectionIcon()}
						</RailButton>
					}
				>
					{studio ? (
						<FileStudioDetails studio={studio} dispatch={dispatch} onOpenSource={onOpenSource} />
					) : inBuilding ? (
						<FolderPanel
							index={index}
							view={view}
							dispatch={dispatch}
							warnings={warnings}
							onOpenSource={onOpenSource}
							projectName={graph.project.name}
						/>
					) : rootGroup ? (
						<GroupPanel index={index} item={rootGroup} projectName={graph.project.name} dispatch={dispatch} />
					) : (
						<EvidenceDock
							index={index}
							view={view}
							dispatch={dispatch}
							warnings={warnings}
							onOpenSource={onOpenSource}
						/>
					)}
				</SidePanel>
			</div>

			<AtlasStatusBar index={index} view={view} dispatch={dispatch} />
		</>
	);
}

/**
 * A scanned project through the lens it calls for: screens, APIs or journeys when
 * the analyzer found them, the folder world otherwise. Files is always one click away.
 */
function ReadyAtlas({ graph, warnings, switcher, onOpenSource }: Readonly<AtlasWorkspaceProps>) {
	const { model, lens, chooseLens, scope, chooseScope, selectedId, select, confirmLink, removeLink } =
		useAtlasLens(graph);
	// Agents read the map the user is looking at, whichever lens shows it.
	useEffect(() => showAtlasGraph(graph, warnings), [graph, warnings]);

	const lenses = useMemo(() => model.lenses(scope), [model, scope]);
	const bar = (
		<>
			{switcher}
			{model.hasRecords ? <LensSwitch lenses={lenses} active={lens} onSelect={chooseLens} /> : null}
		</>
	);
	if (lens === "files") {
		const projects = graph.projects ?? [];
		return (
			<>
				{/* What was recognised, even where nothing was analyzed: an API or an unclassified app still says what it is. */}
				<CoveragePanel
					projects={projects}
					warnings={[]}
					expanded={!projects.some((project) => project.analysis === "calls")}
				/>
				<AtlasWorkspace graph={graph} warnings={warnings} switcher={bar} onOpenSource={onOpenSource} />
			</>
		);
	}
	return (
		<LensWorkspace
			graph={graph}
			warnings={warnings}
			model={model}
			lens={lens}
			scope={scope}
			onScope={chooseScope}
			selectedId={selectedId}
			onSelect={select}
			switcher={bar}
			onOpenSource={onOpenSource}
			onConfirmLink={confirmLink}
			onRemoveLink={removeLink}
		/>
	);
}

/** The stage while a project is being read, or when it couldn't be. */
function SourceNotice({ children }: Readonly<{ children: ReactNode }>) {
	return (
		<div className="flex min-h-0 flex-1 items-center justify-center rounded-xl border border-border bg-soft">
			<div className="flex w-80 flex-col items-center gap-3 text-center text-text">{children}</div>
		</div>
	);
}

interface CodeAtlasPageProps {
	projects: { projectPath: string; projectName: string }[];
	/** The project the rest of Lazify has open, mapped first when nothing was chosen before. */
	activeProjectPath: string | null;
	onOpenSource: (projectPath: string, filePath: string, line?: number) => void;
}

/**
 * Code Atlas: a project as an isometric city of districts and buildings, with
 * the evidence for every connection one click away. It maps any synced
 * project; the sample city is there to try it without one.
 */
export function CodeAtlasPage({ projects, activeProjectPath, onOpenSource }: Readonly<CodeAtlasPageProps>) {
	const { t } = useTranslation();
	const { source, name, state, choose, rescan } = useAtlasSource(projects, activeProjectPath);
	const switcher = <ProjectSwitcher projects={projects} source={source} onChoose={choose} />;

	const body = () => {
		switch (state.status) {
			case "ready":
				return (
					<>
						{state.refreshing ? (
							<p role="status" className="shrink-0 text-xs text-muted">
								{t(T.Refreshing)}
							</p>
						) : null}
						<ReadyAtlas
							key={source}
							graph={state.graph}
							warnings={state.warnings}
							switcher={switcher}
							onOpenSource={(filePath, line) => {
								const root = state.graph.project.root;
								if (root) onOpenSource(root, filePath, line);
							}}
						/>
					</>
				);
			case "scanning":
				return (
					<>
						<PageActions>{switcher}</PageActions>
						<SourceNotice>
							<p className="text-sm font-semibold">{t(T.Mapping, { name })}</p>
							<div className="h-1 w-full overflow-hidden rounded-full bg-border">
								<div
									className="h-full rounded-full bg-accent transition-[width] duration-150 motion-reduce:transition-none"
									style={{ width: `${state.total ? (state.read / state.total) * 100 : 4}%` }}
								/>
							</div>
							<p className="text-xs text-muted">
								{state.total ? t(T.MappingProgress, { read: state.read, total: state.total }) : t(T.FindingFiles)}
							</p>
						</SourceNotice>
					</>
				);
			case "failed":
				return (
					<>
						<PageActions>{switcher}</PageActions>
						<SourceNotice>
							<p className="text-sm font-semibold">{t(T.MappingFailed, { name })}</p>
							{state.error ? <p className="text-xs text-muted">{state.error}</p> : null}
							<button
								type="button"
								onClick={rescan}
								className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accentHover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
							>
								{t(T.TryAgain)}
							</button>
						</SourceNotice>
					</>
				);
		}
	};

	return <div className="relative flex h-full min-h-0 flex-col gap-3 pb-3">{body()}</div>;
}
