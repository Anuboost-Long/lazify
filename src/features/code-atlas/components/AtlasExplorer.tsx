import clsx from "clsx";
import { useState, type Dispatch } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { AtlasIndex } from "../lib/atlas-graph";
import { DISTRICT_STYLES } from "../lib/atlas-layout";
import type { AtlasAction, AtlasView } from "../lib/atlas-navigation";
import { FolderTree, TreeToggle, treeRowClass } from "./FolderTree";

const T = translation.CodeAtlas;

const rowClass = (active: boolean) =>
	clsx(
		"flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
		"focus-visible:outline-2 focus-visible:outline-accent",
		active ? "bg-accent/12 text-text" : "text-muted hover:bg-text/5 hover:text-text",
	);

function SectionLabel({ children }: Readonly<{ children: string }>) {
	return <h3 className="px-2 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted">{children}</h3>;
}

interface AtlasExplorerProps {
	index: AtlasIndex;
	view: AtlasView;
	dispatch: Dispatch<AtlasAction>;
	showAllLinks: boolean;
	onShowAllLinks: (showAll: boolean) => void;
}

/** Every place in the world, reachable without the 3D view: the keyboard and low-spec route to the same code. */
export function AtlasExplorer({ index, view, dispatch, showAllLinks, onShowAllLinks }: Readonly<AtlasExplorerProps>) {
	const { t } = useTranslation();
	// A folder is open if the user opened it, or if it leads to what's on screen now.
	const [toggled, setToggled] = useState<Map<string, boolean>>(() => new Map());
	const onPath = new Set<string>();
	for (const start of [view.sceneId, view.selectedId]) {
		for (
			let node = start ? index.node(start) : undefined;
			node;
			node = node.parentId ? index.node(node.parentId) : undefined
		)
			onPath.add(node.id);
	}
	const isOpen = (folderId: string) => toggled.get(folderId) ?? onPath.has(folderId);
	const toggle = (folderId: string) => setToggled((current) => new Map(current).set(folderId, !isOpen(folderId)));

	return (
		<nav aria-label={t(T.Explorer)} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2">
			<button
				type="button"
				onClick={() => dispatch({ type: "world" })}
				className={rowClass(!view.sceneId && !view.journeyId)}
			>
				<span aria-hidden className="w-4 text-center">
					◎
				</span>
				<span className="truncate font-medium">{t(T.Overview)}</span>
			</button>

			<SectionLabel>{t(T.Districts)}</SectionLabel>
			<ul className="flex flex-col gap-0.5">
				{index.graph.districts.map((district) => {
					const node = index.node(district.nodeId);
					const style = DISTRICT_STYLES[district.role];
					const open = isOpen(district.nodeId);
					return (
						<li key={district.nodeId}>
							<div className="flex items-center">
								<TreeToggle open={open} name={node?.name ?? ""} onToggle={() => toggle(district.nodeId)} />
								<button
									type="button"
									onClick={() => dispatch({ type: "open", id: district.nodeId })}
									aria-current={view.sceneId === district.nodeId ? "true" : undefined}
									className={treeRowClass(view.sceneId === district.nodeId || view.selectedId === district.nodeId)}
								>
									<span aria-hidden className="w-4 text-center" style={{ color: style.color }}>
										{style.icon}
									</span>
									<span className="min-w-0 flex-1 truncate font-medium">{node?.name}</span>
									<span className="tabular-nums text-muted">{index.filesIn(district.nodeId).length}</span>
								</button>
							</div>
							{open ? (
								<FolderTree
									index={index}
									folderId={district.nodeId}
									view={view}
									dispatch={dispatch}
									isOpen={isOpen}
									onToggle={toggle}
								/>
							) : null}
						</li>
					);
				})}
			</ul>

			<SectionLabel>{t(T.Journeys)}</SectionLabel>
			<ul className="flex flex-col gap-0.5">
				{index.graph.journeys.map((journey) => (
					<li key={journey.id}>
						<button
							type="button"
							onClick={() => dispatch({ type: "journey", id: journey.id })}
							className={rowClass(view.journeyId === journey.id)}
						>
							<span aria-hidden className="w-4 text-center text-fuchsia-400">
								↯
							</span>
							<span className="min-w-0 flex-1 truncate font-mono text-[11px]">{journey.title}</span>
							{journey.byAgent ? <span className="text-[10px] text-muted">{t(T.ByAgent)}</span> : null}
							{!journey.byAgent && index.graph.project.simulated ? (
								<span className="text-[10px] text-muted">{t(T.Simulated)}</span>
							) : null}
						</button>
					</li>
				))}
			</ul>

			<SectionLabel>{t(T.ConnectionsLayer)}</SectionLabel>
			<div className="flex gap-1 px-1">
				{[false, true].map((showAll) => (
					<button
						key={String(showAll)}
						type="button"
						aria-pressed={showAllLinks === showAll}
						onClick={() => onShowAllLinks(showAll)}
						className={clsx(
							"flex-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
							"focus-visible:outline-2 focus-visible:outline-accent",
							showAllLinks === showAll
								? "border-accent/50 bg-accent/12 text-text"
								: "border-border text-muted hover:text-text",
						)}
					>
						{t(showAll ? T.ConnectionsAll : T.ConnectionsFocused)}
					</button>
				))}
			</div>
		</nav>
	);
}
