import clsx from "clsx";
import type { TFunction } from "i18next";
import { useMemo, useState, type Dispatch } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { SelectInput } from "@/shared/ui/form/SelectInput";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { SegmentedTabs } from "@/shared/ui/SegmentedTabs";

import { scopeStats, type FolderStats } from "../lib/atlas-building";
import type { AtlasIndex, AtlasNode } from "../lib/atlas-graph";
import { DISTRICT_STYLES } from "../lib/atlas-layout";
import type { AtlasAction, AtlasView } from "../lib/atlas-navigation";
import { scopeName } from "../lib/floor-title";
import { panelGroupsOf, type PanelGroup } from "../lib/panel-groups";
import { EvidenceDock } from "./EvidenceDock";

const T = translation.CodeAtlas;

const PAGE_SIZE = 8;

type PanelTab = "files" | "overview" | "dependencies";
type FileSort = "name" | "symbols" | "links" | "lines";
type FileLayout = "cards" | "rows";

const SORT_LABELS: Record<FileSort, string> = {
	name: T.SortName,
	symbols: T.SortSymbols,
	links: T.SortLinks,
	lines: T.SortLines,
};

const total = (rows: { count: number }[]) => rows.reduce((sum, row) => sum + row.count, 0);

/** A stand-in for the open scope when it's a virtual group, which has no node of its own. */
function virtualScene(index: AtlasIndex, sceneId: string, projectName: string, t: TFunction): AtlasNode | undefined {
	const name = scopeName(index, sceneId, projectName, t);
	return name ? { id: sceneId, kind: "directory", name, path: "", parentId: null } : undefined;
}

const extensionOf = (name: string) => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toUpperCase() : "—");

const controlClass = clsx(
	"h-8 rounded-lg border border-border bg-bg px-2.5 text-xs text-text",
	"focus-visible:outline-2 focus-visible:outline-accent",
);

function Stat({ value, label }: Readonly<{ value: number; label: string }>) {
	return (
		<div className="min-w-0 rounded-lg border border-border px-2.5 py-2">
			<p className="text-base font-semibold tabular-nums text-text">{value.toLocaleString()}</p>
			<p className="truncate text-[11px] text-muted">{label}</p>
		</div>
	);
}

/** What the panel is showing: one floor, or the whole building when none is selected. */
interface PanelScope {
	key: string;
	title: string;
	files: AtlasNode[];
	floor: PanelGroup | null;
}

interface FileListProps {
	index: AtlasIndex;
	scope: PanelScope;
	selectedId: string | null;
	/** A click on a file opens it as a blueprint. */
	onOpen: (id: string) => void;
}

function FileList({ index, scope, selectedId, onOpen }: Readonly<FileListProps>) {
	const { t } = useTranslation();
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState<FileSort>("name");
	const [layout, setLayout] = useState<FileLayout>("cards");
	const [page, setPage] = useState(0);

	const measured = useMemo(
		() =>
			new Map(
				scope.files.map((file) => {
					const { incoming, outgoing } = index.edgesOf(file.id);
					const measures = {
						symbols: index.children(file.id).length,
						links: incoming.length + outgoing.length,
						lines: file.lines ?? 0,
					};
					return [file.id, measures] as const;
				}),
			),
		[index, scope.files],
	);
	const measures = (file: AtlasNode) => measured.get(file.id) ?? { symbols: 0, links: 0, lines: 0 };
	const needle = query.trim().toLowerCase();
	const files = scope.files
		.filter((file) => !needle || file.path.toLowerCase().includes(needle))
		.sort((a, b) => (sort === "name" ? a.path.localeCompare(b.path) : measures(b)[sort] - measures(a)[sort]));
	const pages = Math.max(1, Math.ceil(files.length / PAGE_SIZE));
	const current = Math.min(page, pages - 1);
	const shown = files.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
	const firstPage = Math.max(0, Math.min(current - 2, pages - 5));
	const pageNumbers = Array.from({ length: Math.min(5, pages) }, (_, at) => firstPage + at);

	const pageButton = (label: string, to: number, disabled: boolean, children: string) => (
		<button
			type="button"
			aria-label={label}
			disabled={disabled}
			onClick={() => setPage(to)}
			className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-xs text-muted hover:text-text disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent"
		>
			{children}
		</button>
	);

	return (
		<div className="flex flex-1 flex-col gap-3">
			<div className="flex gap-2">
				<input
					type="search"
					value={query}
					onChange={(event) => {
						setQuery(event.target.value);
						setPage(0);
					}}
					placeholder={t(T.SearchFiles, { name: scope.title })}
					aria-label={t(T.SearchFiles, { name: scope.title })}
					className={clsx(controlClass, "min-w-0 flex-1")}
				/>
				<SelectInput
					value={sort}
					onChange={(next) => setSort(next as FileSort)}
					aria-label={t(T.SortBy)}
					size="sm"
					className="w-fit! shrink-0 text-xs!"
					options={(Object.keys(SORT_LABELS) as FileSort[]).map((option) => ({
						value: option,
						label: t(SORT_LABELS[option]),
					}))}
				/>
				<div className="flex gap-0.5 rounded-lg border border-border p-0.5">
					{(["cards", "rows"] as const).map((option) => (
						<button
							key={option}
							type="button"
							aria-pressed={layout === option}
							aria-label={t(option === "cards" ? T.ViewCards : T.ViewRows)}
							title={t(option === "cards" ? T.ViewCards : T.ViewRows)}
							onClick={() => setLayout(option)}
							className={clsx(
								"flex h-7 w-7 items-center justify-center rounded-md text-sm focus-visible:outline-2 focus-visible:outline-accent",
								layout === option ? "bg-accent/14 text-accent" : "text-muted hover:text-text",
							)}
						>
							{option === "cards" ? "▦" : "☰"}
						</button>
					))}
				</div>
			</div>

			{files.length ? (
				<ul className={clsx("grid gap-2", layout === "cards" ? "grid-cols-2" : "grid-cols-1")}>
					{shown.map((file) => {
						const { symbols, links, lines } = measures(file);
						const selected = file.id === selectedId;
						return (
							<li key={file.id} className="min-w-0">
								<button
									type="button"
									onClick={() => onOpen(file.id)}
									aria-pressed={selected}
									className={clsx(
										"flex w-full min-w-0 flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-colors",
										"focus-visible:outline-2 focus-visible:outline-accent",
										selected ? "border-accent bg-accent/10" : "border-border hover:bg-text/5",
										layout === "rows" && "flex-row items-center gap-2.5",
									)}
								>
									<span className="w-fit rounded-sm bg-accent/14 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent">
										{extensionOf(file.name)}
									</span>
									<span className="min-w-0 flex-1">
										<span className="block truncate text-xs font-medium text-text">{file.name}</span>
										<span className="block truncate text-[11px] text-muted">
											{lines ? `${t(T.LinesCount, { count: lines })} · ` : ""}
											{t(T.SymbolsCount, { count: symbols })} · {t(T.LinksCount, { count: links })}
										</span>
									</span>
								</button>
							</li>
						);
					})}
				</ul>
			) : (
				<p className="py-6 text-center text-xs text-muted">{t(T.NoMatchingFiles, { query })}</p>
			)}

			{files.length ? (
				<div className="mt-auto flex items-center justify-between gap-2 pt-1">
					<p className="min-w-0 truncate text-[11px] text-muted">
						{t(T.ShowingFiles, {
							from: current * PAGE_SIZE + 1,
							to: current * PAGE_SIZE + shown.length,
							count: files.length,
						})}
					</p>
					{pages > 1 ? (
						<div className="flex shrink-0 items-center gap-1">
							{pageButton(t(T.PagePrevious), current - 1, current === 0, "‹")}
							{pageNumbers.map((number) => (
								<button
									key={number}
									type="button"
									aria-label={t(T.PageNumber, { page: number + 1 })}
									aria-current={number === current ? "page" : undefined}
									onClick={() => setPage(number)}
									className={clsx(
										"h-7 min-w-7 rounded-md border px-1 text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-accent",
										number === current
											? "border-accent bg-accent text-white"
											: "border-border text-muted hover:text-text",
									)}
								>
									{number + 1}
								</button>
							))}
							{pageButton(t(T.PageNext), current + 1, current === pages - 1, "›")}
						</div>
					) : null}
				</div>
			) : null}
		</div>
	);
}

interface ScopeRow {
	id: string;
	title: string;
	count: number;
	icon: "folder" | "page";
}

function NodeRows({
	rows,
	onOpen,
	count,
}: Readonly<{ rows: ScopeRow[]; onOpen: (id: string) => void; count: (rowCount: number) => string }>) {
	return (
		<ul className="flex flex-col gap-0.5">
			{rows.map((row) => (
				<li key={row.id}>
					<button
						type="button"
						onClick={() => onOpen(row.id)}
						className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-text hover:bg-text/5 focus-visible:outline-2 focus-visible:outline-accent"
					>
						<UiIcon name={row.icon} className="h-3.5 w-3.5 shrink-0 text-muted" />
						<span className="min-w-0 flex-1 truncate">{row.title}</span>
						<span className="shrink-0 tabular-nums text-muted">{count(row.count)}</span>
					</button>
				</li>
			))}
		</ul>
	);
}

interface FolderTabsProps {
	index: AtlasIndex;
	groups: PanelGroup[];
	scope: PanelScope;
	stats: FolderStats;
	selectedId: string | null;
	dispatch: Dispatch<AtlasAction>;
}

function FolderTabs({ index, groups, scope, stats, selectedId, dispatch }: Readonly<FolderTabsProps>) {
	const { t } = useTranslation();
	const [tab, setTab] = useState<PanelTab>("files");
	const folderRows = (folderIds: string[]): ScopeRow[] =>
		folderIds.flatMap((id) => {
			const folder = index.node(id);
			return folder ? [{ id, title: folder.name, count: index.filesIn(id).length, icon: "folder" as const }] : [];
		});
	const floorRows: ScopeRow[] = groups.map((floor) => ({
		id: floor.id,
		title: floor.title,
		count: floor.fileIds.length,
		icon: "folder",
	}));
	const folders = scope.floor ? folderRows(scope.floor.folderIds) : floorRows;
	const importCount = (count: number) => t(T.ImportsCount, { count });

	return (
		<>
			<SegmentedTabs
				active={tab}
				onSelect={setTab}
				tabs={[
					{ id: "files", label: T.TabFiles, icon: "page", badge: stats.files },
					{ id: "overview", label: T.TabOverview, icon: "folder" },
					{ id: "dependencies", label: T.TabDependencies, icon: "git-branch" },
				]}
			/>
			<div className="flex flex-1 flex-col gap-3">
				{tab === "files" ? (
					<FileList
						key={scope.key}
						index={index}
						scope={scope}
						selectedId={selectedId}
						onOpen={(id) => dispatch({ type: "open", id })}
					/>
				) : null}
				{tab === "overview" ? (
					<>
						<h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t(T.FoldersHeading)}</h4>
						{folders.length ? (
							<NodeRows
								rows={folders}
								onOpen={(id) => dispatch({ type: scope.floor ? "open" : "select", id })}
								count={(count) => t(T.FilesCount, { count })}
							/>
						) : (
							<p className="text-xs text-muted">{t(T.NoFolders)}</p>
						)}
					</>
				) : null}
				{tab === "dependencies" ? (
					<>
						{stats.uses.length || stats.usedBy.length ? null : (
							<p className="text-xs text-muted">{t(T.NoDependencies)}</p>
						)}
						{[
							{ title: T.ImportsFrom, rows: stats.uses },
							{ title: T.ImportedBy, rows: stats.usedBy },
						].map(({ title, rows }) =>
							rows.length ? (
								<section key={title} className="flex flex-col gap-1">
									<h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t(title)}</h4>
									<NodeRows
										rows={rows.map((row) => ({
											id: row.id,
											title: index.node(row.id)?.name ?? "",
											count: row.count,
											icon: index.node(row.id)?.kind === "file" ? "page" : "folder",
										}))}
										onOpen={(id) => dispatch({ type: "open", id })}
										count={importCount}
									/>
								</section>
							) : null,
						)}
					</>
				) : null}
			</div>
		</>
	);
}

interface FolderPanelProps {
	index: AtlasIndex;
	view: AtlasView;
	dispatch: Dispatch<AtlasAction>;
	warnings: string[];
	onOpenSource: (path: string, line?: number) => void;
	/** The project's name, which stands for its loose root files. */
	projectName: string;
}

/**
 * The right panel while a folder is open: what the selected part (a folder or a virtual group)
 * or the whole folder holds, its files as cards, and what it imports and
 * is imported by. A selected file shows its evidence instead.
 */
export function FolderPanel({
	index,
	view,
	dispatch,
	warnings,
	onOpenSource,
	projectName,
}: Readonly<FolderPanelProps>) {
	const { t } = useTranslation();
	const sceneId = view.sceneId ?? "";
	const { groups, groupIdOf, allFileIds } = panelGroupsOf(index, sceneId, projectName, t);
	const scene = index.node(sceneId) ?? virtualScene(index, sceneId, projectName, t);
	const selected = view.selectedId ? index.node(view.selectedId) : undefined;
	const groupId = groupIdOf(view.selectedId);
	const floor = groups.find((candidate) => candidate.id === groupId) ?? null;
	const { files, stats } = useMemo(() => {
		const nodes = (floor ? floor.fileIds : allFileIds).flatMap((id) => index.node(id) ?? []);
		const folders = floor ? floor.folderIds.length : groups.length;
		return {
			files: nodes,
			stats: scopeStats(
				index,
				nodes.map((file) => file.id),
				folders,
				sceneId,
			),
		};
	}, [index, sceneId, floor?.id, groups.length, allFileIds]);
	if (!scene) return null;

	if (selected?.kind !== "directory" && selected) {
		return (
			<div className="flex min-h-0 flex-1 flex-col">
				<button
					type="button"
					onClick={() => dispatch({ type: "select", id: floor?.id ?? sceneId })}
					className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-left text-xs text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
				>
					<UiIcon name="arrow-left" className="h-3 w-3" />
					{t(T.BackTo, { name: floor ? floor.title : scene.name })}
				</button>
				<button
					type="button"
					onClick={() => dispatch({ type: "open", id: selected.id })}
					className="mx-4 mt-3 rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accentHover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
				>
					{t(T.OpenBlueprint)}
				</button>
				<EvidenceDock index={index} view={view} dispatch={dispatch} warnings={warnings} onOpenSource={onOpenSource} />
			</div>
		);
	}

	const title = floor ? floor.title : t(T.WholeFolder);
	const scope: PanelScope = { key: floor?.id ?? sceneId, title: floor ? title : scene.name, files, floor };
	const district = index.districtOf(sceneId);
	const style = district && DISTRICT_STYLES[district.role];
	const folderNode = floor?.openFolderId ? index.node(floor.openFolderId) : undefined;
	const description =
		folderNode?.agentNote ??
		folderNode?.summary ??
		(floor ? undefined : (scene.agentNote ?? scene.summary ?? district?.description)) ??
		t(T.FolderSummary, { files: stats.files, folders: stats.folders });
	const trail = floor ? `${scene.name} / ${title}` : scene.name;
	const groupedBy = (() => {
		if (floor?.isMore) return t(T.GroupedSmallFolders);
		if (
			floor?.groupKind === "semantic" ||
			groups.some((candidate) => candidate.groupKind === "semantic" && !candidate.isMore)
		)
			return t(T.GroupedByType);
		return groups.length ? t(T.GroupedByFolder) : null;
	})();

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
			<header className="flex flex-col gap-1">
				<p className="truncate font-mono text-[11px] text-muted">{floor ? `${trail} · ${floor.scopePath}` : trail}</p>
				<div className="flex items-center gap-2">
					<span aria-hidden className="text-lg" style={{ color: style?.color }}>
						{style?.icon ?? "◌"}
					</span>
					<h3 className="min-w-0 flex-1 truncate text-xl font-semibold text-text">{title}</h3>
					{floor ? (
						<span className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
							{t(floor.groupKind === "directory" ? T.FolderTag : T.CollectionTag)}
						</span>
					) : null}
					<div className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-center">
						<p className="text-base font-semibold tabular-nums text-text">{stats.files.toLocaleString()}</p>
						<p className="text-[10px] text-muted">{t(T.StatFiles)}</p>
					</div>
					{folderNode ? (
						<button
							type="button"
							onClick={() => dispatch({ type: "open", id: folderNode.id })}
							className="shrink-0 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-text hover:bg-text/5 focus-visible:outline-2 focus-visible:outline-accent"
						>
							{t(T.OpenFloor)}
						</button>
					) : null}
				</div>
				<p className="text-xs text-muted">{description}</p>
				{groupedBy ? <p className="text-[11px] font-medium text-accent">{groupedBy}</p> : null}
			</header>

			<FolderTabs
				index={index}
				groups={groups}
				scope={scope}
				stats={stats}
				selectedId={view.selectedId}
				dispatch={dispatch}
			/>

			<div className="mt-auto grid grid-cols-4 gap-2 pt-1">
				<Stat value={stats.folders} label={t(T.StatFolders)} />
				<Stat value={stats.symbols} label={t(T.StatSymbols)} />
				<Stat value={total(stats.uses)} label={t(T.StatImports)} />
				<Stat value={total(stats.usedBy)} label={t(T.StatUsages)} />
			</div>
		</div>
	);
}
