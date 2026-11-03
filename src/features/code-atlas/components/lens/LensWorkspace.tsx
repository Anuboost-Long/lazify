import clsx from "clsx";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { PageActions } from "@/app/components/PageChrome";
import { translation } from "@/i18n/translation";

import { useLensView } from "../../hooks/use-lens-view";
import type { AtlasGraph } from "../../lib/atlas-graph";
import type { LensId, LensModel } from "../../lib/lens-model";
import { AgentAccess } from "../AgentAccess";
import { ToolsWindow } from "../ToolsWindow";
import { ApiCatalog } from "./ApiCatalog";
import { ApiDetail } from "./ApiDetail";
import { CoveragePanel } from "./CoveragePanel";
import { FlowHologram } from "./FlowHologram";
import { HoloPanel } from "./HoloPanel";
import { JourneyList, ScreenCatalog } from "./ScreenCatalog";
import { ScreenFoundation } from "./ScreenFoundation";
import { ScreensBoard } from "./ScreensBoard";
import { TraceView } from "./TraceView";
import { ViewToggle } from "./ViewToggle";

const T = translation.CodeAtlas;

type ListLens = Exclude<LensId, "files">;

interface LensWorkspaceProps {
	graph: AtlasGraph;
	warnings: string[];
	model: LensModel;
	lens: ListLens;
	scope: string | null;
	onScope: (scope: string | null) => void;
	selectedId: string | null;
	onSelect: (id: string | null) => void;
	/** The page's project picker and lens switch. */
	switcher: ReactNode;
	onOpenSource: (path: string, line: number) => void;
	/** The user's say-so that an app calls a server, which settles a matched route as verified. */
	onConfirmLink: (from: string, to: string) => void;
	onRemoveLink: (from: string, to: string) => void;
}

const LENS_TITLES: Record<ListLens, string> = {
	screens: T.LensScreens,
	apis: T.LensApis,
	journeys: T.LensJourneys,
};

const PROMPTS: Record<ListLens, string> = {
	screens: T.SelectPromptScreens,
	apis: T.SelectPromptApis,
	journeys: T.SelectPromptJourneys,
};

function Detail({
	model,
	lens,
	selectedId,
	showFlow = true,
	onOpenSource,
	onConfirmLink,
	onRemoveLink,
}: Readonly<
	Pick<LensWorkspaceProps, "model" | "lens" | "selectedId" | "onOpenSource" | "onConfirmLink" | "onRemoveLink"> & {
		showFlow?: boolean;
	}
>) {
	const { t } = useTranslation();
	const foundation = selectedId && lens !== "apis" ? model.foundation(selectedId) : null;
	const api = selectedId && lens === "apis" ? model.api(selectedId) : null;

	if (lens === "screens" && foundation) return <ScreenFoundation foundation={foundation} onOpenSource={onOpenSource} />;
	if (lens === "journeys" && foundation && selectedId)
		return <TraceView screen={foundation.screen} traces={model.traces(selectedId)} onOpenSource={onOpenSource} />;
	if (api)
		return (
			<ApiDetail
				detail={api}
				showFlow={showFlow}
				onOpenSource={onOpenSource}
				onConfirmLink={onConfirmLink}
				onRemoveLink={onRemoveLink}
			/>
		);
	return <p className="text-xs text-muted">{t(PROMPTS[lens])}</p>;
}

/**
 * The lens views: a catalog of what the project exposes beside the detail of
 * the one picked. Plain lists, so it reads the same with or without WebGL.
 */
export function LensWorkspace(props: Readonly<LensWorkspaceProps>) {
	const { graph, warnings, model, lens, scope, onScope, selectedId, onSelect, switcher, onOpenSource } = props;
	const { onConfirmLink, onRemoveLink } = props;
	const { t } = useTranslation();
	const [query, setQuery] = useState("");
	const apps = (graph.projects ?? []).filter((project) => project.analysis === "calls");
	const { view, chooseView } = useLensView();
	const onBoard = lens === "screens" && view === "scene";

	const screens = useMemo(() => model.screens(scope), [model, scope]);
	const journeys = useMemo(() => model.journeys(scope), [model, scope]);
	const apis = useMemo(() => model.apis(scope), [model, scope]);
	const hologram = useMemo(() => {
		if (!selectedId) return null;
		if (lens === "apis") {
			const detail = model.api(selectedId);
			if (detail?.kind !== "endpoint") return null;
			const { endpoint } = detail;
			return { chain: detail.chain, root: { name: endpoint.name, at: endpoint.at }, rootLayer: "endpoint" as const };
		}
		const chain = model.uiFlow(selectedId);
		const screen = model.foundation(selectedId)?.screen;
		if (!chain || !screen || chain.steps.length === 0) return null;
		return { chain, root: { name: screen.name, at: screen.at }, rootLayer: "screen" as const };
	}, [model, lens, selectedId]);
	const [panels, setPanels] = useState({ list: true, detail: true });
	const togglePanel = (panel: "list" | "detail") => setPanels((current) => ({ ...current, [panel]: !current[panel] }));

	const catalog = (
		<>
			<div className="flex flex-col gap-2 border-b border-border p-3">
				{apps.length > 1 ? (
					<label className="flex flex-col gap-1 text-[11px] text-muted">
						<span className="sr-only">{t(T.ScopeLabel)}</span>
						<select
							value={scope ?? ""}
							onChange={(event) => onScope(event.target.value || null)}
							className="h-8 rounded-md border border-border bg-soft px-2 text-xs text-text focus-visible:outline-2 focus-visible:outline-accent"
						>
							<option value="">{t(T.ScopeAll)}</option>
							{apps.map((app) => (
								<option key={app.id} value={app.id}>
									{app.name}
								</option>
							))}
						</select>
					</label>
				) : null}
				<input
					type="search"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					aria-label={t(lens === "apis" ? T.SearchApis : T.SearchScreens)}
					placeholder={t(lens === "apis" ? T.SearchApis : T.SearchScreens)}
					className="h-8 rounded-md border border-border bg-soft px-2.5 text-xs text-text placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
				/>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto">
				{lens === "screens" ? (
					<ScreenCatalog groups={screens} query={query} selectedId={selectedId} onSelect={onSelect} />
				) : null}
				{lens === "journeys" ? (
					<JourneyList screens={journeys} query={query} selectedId={selectedId} onSelect={onSelect} />
				) : null}
				{lens === "apis" ? (
					<ApiCatalog catalog={apis} query={query} selectedId={selectedId} onSelect={onSelect} />
				) : null}
			</div>
		</>
	);

	return (
		<>
			<PageActions>{switcher}</PageActions>
			<ToolsWindow>
				{lens === "screens" ? <ViewToggle view={view} onSelect={chooseView} /> : null}
				<AgentAccess />
			</ToolsWindow>
			<div className="flex min-h-0 flex-1 flex-col gap-3">
				<CoveragePanel projects={graph.projects ?? []} warnings={warnings} />
				{hologram ? (
					<div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-border">
						<FlowHologram {...hologram} onOpenSource={onOpenSource} />
						<HoloPanel
							side="left"
							title={t(LENS_TITLES[lens])}
							open={panels.list}
							onToggle={() => togglePanel("list")}
							width="w-80"
						>
							{catalog}
						</HoloPanel>
						<HoloPanel
							side="right"
							title={t(T.PanelDetails)}
							open={panels.detail}
							onToggle={() => togglePanel("detail")}
							width="w-96"
						>
							<div className="min-h-0 flex-1 overflow-y-auto p-4">
								<Detail
									model={model}
									lens={lens}
									selectedId={selectedId}
									showFlow={false}
									onOpenSource={onOpenSource}
									onConfirmLink={onConfirmLink}
									onRemoveLink={onRemoveLink}
								/>
							</div>
						</HoloPanel>
					</div>
				) : (
					<div className="flex min-h-0 flex-1 gap-3">
						<aside
							className={clsx(
								"w-80 shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-bg",
								onBoard && selectedId ? "hidden" : "flex",
							)}
						>
							{catalog}
						</aside>
						{onBoard ? (
							<div className="min-w-0 flex-1">
								<ScreensBoard
									groups={screens}
									foundation={selectedId ? model.foundation(selectedId) : null}
									coreLabel={graph.project.name}
									onSelect={onSelect}
									onOpenSource={onOpenSource}
								/>
							</div>
						) : null}
						{onBoard && !selectedId ? null : (
							<section
								className={clsx(
									"overflow-y-auto rounded-xl border border-border bg-bg p-4",
									onBoard ? "w-96 shrink-0" : "min-w-0 flex-1",
								)}
							>
								<Detail
									model={model}
									lens={lens}
									selectedId={selectedId}
									onOpenSource={onOpenSource}
									onConfirmLink={onConfirmLink}
									onRemoveLink={onRemoveLink}
								/>
							</section>
						)}
					</div>
				)}
			</div>
		</>
	);
}
