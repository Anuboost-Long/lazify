import clsx from "clsx";
import type { Dispatch, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { AtlasEdge, AtlasIndex, AtlasNode, Confidence, DistrictRole } from "../lib/atlas-graph";
import { DISTRICT_STYLES } from "../lib/atlas-layout";
import type { AtlasAction, AtlasView } from "../lib/atlas-navigation";

const T = translation.CodeAtlas;

const EDGE_LABELS: Record<AtlasEdge["kind"], string> = {
	contains: T.EdgeContains,
	imports: T.EdgeImports,
	exports: T.EdgeExports,
	calls: T.EdgeCalls,
	implements: T.EdgeImplements,
	routes_to: T.EdgeRoutesTo,
	reads: T.EdgeReads,
	writes: T.EdgeWrites,
	references: T.EdgeReferences,
	consumes: T.EdgeConsumes,
	depends_on: T.EdgeDependsOn,
	handles: T.EdgeHandles,
	publishes: T.EdgePublishes,
	renders: T.EdgeRenders,
	requests: T.EdgeRequests,
	returns: T.EdgeReturns,
	triggers: T.EdgeTriggers,
};

const CONFIDENCE_LABELS: Record<Confidence, string> = {
	verified: T.Verified,
	inferred: T.Inferred,
	observed: T.Observed,
};

const ROLE_LABELS: Record<DistrictRole, string> = {
	ui: T.RoleUi,
	api: T.RoleApi,
	controllers: T.RoleControllers,
	services: T.RoleServices,
	data: T.RoleData,
	unknown: T.RoleUnknown,
};

const CONTROLS = [
	T.ControlSelect,
	T.ControlOpen,
	T.ControlPan,
	T.ControlTurn,
	T.ControlZoom,
	T.ControlBack,
	T.ControlArrows,
	T.ControlPanels,
];

const actionClass = (primary: boolean) =>
	clsx(
		"w-full rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
		"disabled:cursor-not-allowed disabled:opacity-50",
		primary ? "bg-accent text-white hover:bg-accentHover" : "border border-border text-text hover:bg-text/5",
	);

export function ConfidenceBadge({ confidence }: Readonly<{ confidence: Confidence }>) {
	const { t } = useTranslation();
	return (
		<span
			className={clsx(
				"inline-flex shrink-0 items-center gap-1 rounded-sm border px-1.5 py-px text-[10px] font-semibold",
				confidence === "inferred" ? "border-dashed border-warning/60 text-warning" : "border-success/50 text-success",
			)}
		>
			<span aria-hidden>{confidence === "inferred" ? "?" : "✓"}</span>
			{t(CONFIDENCE_LABELS[confidence])}
		</span>
	);
}

function Section({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
	return (
		<section className="border-t border-border px-4 py-3">
			<h3 className="pb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</h3>
			{children}
		</section>
	);
}

function Location({ path, line }: Readonly<{ path: string; line?: number }>) {
	return (
		<span className="block truncate font-mono text-[11px] text-muted">
			{path}
			{line ? `:${line}` : ""}
		</span>
	);
}

function EdgeList({
	edges,
	otherEnd,
	index,
	onOpen,
}: Readonly<{ edges: AtlasEdge[]; otherEnd: "from" | "to"; index: AtlasIndex; onOpen: (id: string) => void }>) {
	const { t } = useTranslation();
	if (!edges.length) return <p className="text-xs text-muted">{t(T.NoConnections)}</p>;
	return (
		<ul className="flex flex-col gap-1">
			{edges.map((edge) => {
				const other = index.node(edge[otherEnd]);
				return (
					<li key={edge.id}>
						<button
							type="button"
							onClick={() => other && onOpen(other.id)}
							className="flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-text/5 focus-visible:outline-2 focus-visible:outline-accent"
						>
							<span className="flex items-center gap-2">
								<span className="text-[11px] text-muted">{t(EDGE_LABELS[edge.kind])}</span>
								<span className="min-w-0 flex-1 truncate text-xs font-medium text-text">{other?.name}</span>
								<ConfidenceBadge confidence={edge.confidence} />
							</span>
							{edge.evidence ? <Location path={edge.evidence.path} line={edge.evidence.line} /> : null}
						</button>
					</li>
				);
			})}
		</ul>
	);
}

/** What an agent wrote about a node, set apart and labelled so it's never read as a scanned fact. */
function AgentNote({ note }: Readonly<{ note?: string }>) {
	const { t } = useTranslation();
	if (!note) return null;
	return (
		<div className="mt-2 rounded-md border border-dashed border-accent/40 px-2 py-1.5">
			<p className="text-[10px] font-semibold uppercase tracking-wide text-accent">{t(T.AgentNote)}</p>
			<p className="mt-0.5 text-xs leading-relaxed text-text">{note}</p>
		</div>
	);
}

function Header({
	eyebrow,
	title,
	color,
	children,
}: Readonly<{ eyebrow: string; title: string; color?: string; children?: ReactNode }>) {
	return (
		<header className="px-4 pb-3 pt-4">
			<p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color }}>
				{eyebrow}
			</p>
			<h2 className="mt-1 truncate text-base font-semibold text-text">{title}</h2>
			{children}
		</header>
	);
}

function FileEvidence({
	file,
	index,
	dispatch,
	onOpenSource,
}: Readonly<{
	file: AtlasNode;
	index: AtlasIndex;
	dispatch: Dispatch<AtlasAction>;
	onOpenSource: (path: string, line?: number) => void;
}>) {
	const { t } = useTranslation();
	const district = index.districtOf(file.id);
	const style = district && DISTRICT_STYLES[district.role];
	const { incoming, outgoing } = index.edgesOf(file.id);
	const symbols = index.children(file.id);
	const open = (id: string) => dispatch({ type: "open", id });
	const simulated = index.graph.project.simulated;

	return (
		<>
			<Header eyebrow={index.node(district?.nodeId ?? "")?.name ?? ""} title={file.name} color={style?.color}>
				<Location path={file.path} />
				{file.summary ? <p className="mt-2 text-xs leading-relaxed text-muted">{file.summary}</p> : null}
				<AgentNote note={file.agentNote} />
			</Header>
			<div className="flex flex-col gap-1.5 px-4 pb-3">
				<button
					type="button"
					disabled={simulated}
					onClick={() => onOpenSource(file.path, symbols[0]?.startLine)}
					className={actionClass(true)}
				>
					{t(T.OpenSource)}
				</button>
				{simulated ? <p className="text-[11px] leading-relaxed text-muted">{t(T.OpenSourceUnavailable)}</p> : null}
			</div>
			<Section title={t(T.Symbols)}>
				<ul className="flex flex-col gap-1">
					{symbols.map((symbol) => (
						<li key={symbol.id} className="flex items-baseline gap-2 text-xs">
							<span className="min-w-0 flex-1 truncate font-mono text-text">{symbol.name}</span>
							<span className="shrink-0 font-mono text-[11px] text-muted">
								{t(T.Lines, { start: symbol.startLine, end: symbol.endLine })}
							</span>
						</li>
					))}
				</ul>
			</Section>
			<Section title={t(T.Uses)}>
				<EdgeList edges={outgoing} otherEnd="to" index={index} onOpen={open} />
			</Section>
			<Section title={t(T.UsedBy)}>
				<EdgeList edges={incoming} otherEnd="from" index={index} onOpen={open} />
			</Section>
		</>
	);
}

function DistrictEvidence({
	node,
	index,
	view,
	dispatch,
}: Readonly<{ node: AtlasNode; index: AtlasIndex; view: AtlasView; dispatch: Dispatch<AtlasAction> }>) {
	const { t } = useTranslation();
	const district = index.districtOf(node.id);
	if (!district) return null;
	const style = DISTRICT_STYLES[district.role];
	const files = index.filesIn(node.id);
	const symbols = files.reduce((sum, file) => sum + index.children(file.id).length, 0);
	const links = index.districtLinks.filter((link) => link.from === node.id || link.to === node.id);

	return (
		<>
			<Header eyebrow={t(T.District)} title={node.name} color={style.color}>
				<Location path={node.path} />
				<p className="mt-2 text-xs leading-relaxed text-muted">{district.description}</p>
				<AgentNote note={node.agentNote} />
				<p className="mt-2 text-xs text-text">
					{t(T.FilesCount, { count: files.length })} · {t(T.SymbolsCount, { count: symbols })}
				</p>
			</Header>
			{view.sceneId === node.id ? null : (
				<div className="px-4 pb-3">
					<button type="button" onClick={() => dispatch({ type: "open", id: node.id })} className={actionClass(true)}>
						{t(T.EnterDistrict)}
					</button>
				</div>
			)}
			<Section title={t(T.Connections)}>
				<ul className="flex flex-col gap-1">
					{links.map((link) => {
						const outgoing = link.from === node.id;
						const other = index.node(outgoing ? link.to : link.from);
						return (
							<li key={`${link.from}->${link.to}`}>
								<button
									type="button"
									onClick={() => other && dispatch({ type: "select", id: other.id })}
									className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-text/5 focus-visible:outline-2 focus-visible:outline-accent"
								>
									<span aria-hidden className="text-muted">
										{outgoing ? "→" : "←"}
									</span>
									<span className="min-w-0 flex-1 truncate font-medium text-text">{other?.name}</span>
									<span className="tabular-nums text-muted">{link.count}</span>
									<ConfidenceBadge confidence={link.confidence} />
								</button>
							</li>
						);
					})}
				</ul>
			</Section>
		</>
	);
}

function JourneyEvidence({
	index,
	view,
	dispatch,
}: Readonly<{ index: AtlasIndex; view: AtlasView; dispatch: Dispatch<AtlasAction> }>) {
	const { t } = useTranslation();
	const journey = index.graph.journeys.find((candidate) => candidate.id === view.journeyId);
	const steps = view.journeyId ? index.journeySteps(view.journeyId) : [];
	if (!journey) return null;

	return (
		<>
			<Header eyebrow={t(T.Journey)} title={journey.title} color="#e879f9">
				{index.graph.project.simulated ? (
					<p className="mt-1 text-[11px] text-warning">{t(T.JourneySimulated)}</p>
				) : null}
				<p className="mt-2 text-xs text-muted">{t(T.StepOf, { step: view.step + 1, count: steps.length })}</p>
			</Header>
			<div className="flex gap-1.5 px-4 pb-3">
				<button
					type="button"
					disabled={view.step === 0}
					onClick={() => dispatch({ type: "step", to: view.step - 1 })}
					className={actionClass(false)}
				>
					{t(T.PreviousStep)}
				</button>
				<button
					type="button"
					disabled={view.step >= steps.length - 1}
					onClick={() => dispatch({ type: "step", to: view.step + 1 })}
					className={actionClass(false)}
				>
					{t(T.NextStep)}
				</button>
			</div>
			<ol className="flex flex-col border-t border-border px-2 py-2">
				{steps.map((step, at) => (
					<li key={step.edge.id}>
						<button
							type="button"
							onClick={() => dispatch({ type: "step", to: at })}
							aria-current={at === view.step ? "step" : undefined}
							className={clsx(
								"flex w-full gap-2.5 rounded-md px-2 py-2 text-left focus-visible:outline-2 focus-visible:outline-accent",
								at === view.step ? "bg-fuchsia-500/10" : "hover:bg-text/5",
							)}
						>
							<span
								className={clsx(
									"mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
									at === view.step ? "bg-fuchsia-500 text-white" : "border border-border text-muted",
								)}
							>
								{at + 1}
							</span>
							<span className="flex min-w-0 flex-1 flex-col gap-0.5">
								<span className="truncate font-mono text-xs text-text">{step.from.name}</span>
								<span className="flex items-center gap-1.5 text-[11px] text-muted">
									{t(EDGE_LABELS[step.edge.kind])}
									<span className="min-w-0 truncate font-mono text-text">{step.to.name}</span>
								</span>
								{step.edge.evidence ? <Location path={step.edge.evidence.path} line={step.edge.evidence.line} /> : null}
								{step.edge.note ? <span className="text-[11px] italic text-muted">{step.edge.note}</span> : null}
							</span>
							<ConfidenceBadge confidence={step.edge.confidence} />
						</button>
					</li>
				))}
			</ol>
			<div className="border-t border-border px-4 py-3">
				<button type="button" onClick={() => dispatch({ type: "back" })} className={actionClass(false)}>
					{t(T.EndJourney)}
				</button>
			</div>
		</>
	);
}

function ProjectEvidence({
	index,
	dispatch,
	warnings,
}: Readonly<{ index: AtlasIndex; dispatch: Dispatch<AtlasAction>; warnings: string[] }>) {
	const { t } = useTranslation();
	const files = index.graph.nodes.filter((node) => node.kind === "file").length;
	const journey = index.graph.journeys[0];

	return (
		<>
			<Header eyebrow={t(T.Project)} title={index.graph.project.name}>
				<p className="mt-1 text-xs text-text">
					{t(T.DistrictsCount, { count: index.graph.districts.length })} · {t(T.FilesCount, { count: files })}
				</p>
				{index.graph.project.simulated ? (
					<p className="mt-2 text-xs leading-relaxed text-muted">{t(T.SampleNotice)}</p>
				) : null}
			</Header>
			{journey ? (
				<div className="px-4 pb-3">
					<button
						type="button"
						onClick={() => dispatch({ type: "journey", id: journey.id })}
						className={actionClass(true)}
					>
						{t(T.FollowRequest, { route: journey.title })}
					</button>
				</div>
			) : null}
			{warnings.length ? (
				<Section title={t(T.Warnings)}>
					<ul className="flex flex-col gap-1 text-xs text-warning">
						{warnings.map((warning) => (
							<li key={warning}>{warning}</li>
						))}
					</ul>
				</Section>
			) : null}
			<Section title={t(T.Legend)}>
				<ul className="flex flex-col gap-1.5">
					{index.graph.districts.map((district) => {
						const style = DISTRICT_STYLES[district.role];
						return (
							<li key={district.nodeId} className="flex items-center gap-2 text-xs text-text">
								<span aria-hidden className="w-4 text-center" style={{ color: style.color }}>
									{style.icon}
								</span>
								{t(ROLE_LABELS[district.role])}
							</li>
						);
					})}
					<li className="flex items-center gap-2 text-xs text-text">
						<span aria-hidden className="w-4 border-t-2 border-teal-300" />
						{t(T.Verified)}
					</li>
					<li className="flex items-center gap-2 text-xs text-text">
						<span aria-hidden className="w-4 border-t-2 border-dashed border-slate-400" />
						{t(T.Inferred)}
					</li>
				</ul>
			</Section>
			<Section title={t(T.Controls)}>
				<ul className="flex flex-col gap-1 text-xs text-muted">
					{CONTROLS.map((key) => (
						<li key={key}>{t(key)}</li>
					))}
				</ul>
			</Section>
		</>
	);
}

interface EvidenceDockProps {
	index: AtlasIndex;
	view: AtlasView;
	dispatch: Dispatch<AtlasAction>;
	/** What the scan couldn't map faithfully, shown with the project. */
	warnings: string[];
	/** Opens a file, relative to the project, in Lazify's editor. */
	onOpenSource: (path: string, line?: number) => void;
}

/** What the selection is, where it lives, and the source evidence for every connection drawn in the world. */
export function EvidenceDock({ index, view, dispatch, warnings, onOpenSource }: Readonly<EvidenceDockProps>) {
	const { t } = useTranslation();
	const selected = view.selectedId ? index.node(view.selectedId) : undefined;

	const body = () => {
		if (view.journeyId) return <JourneyEvidence index={index} view={view} dispatch={dispatch} />;
		switch (selected?.kind) {
			case "file":
				return <FileEvidence file={selected} index={index} dispatch={dispatch} onOpenSource={onOpenSource} />;
			case "directory":
				return <DistrictEvidence node={selected} index={index} view={view} dispatch={dispatch} />;
			default:
				return <ProjectEvidence index={index} dispatch={dispatch} warnings={warnings} />;
		}
	};

	return (
		<aside aria-label={t(T.EvidenceDock)} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
			{body()}
		</aside>
	);
}
