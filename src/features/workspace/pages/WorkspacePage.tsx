import clsx from "clsx";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { appRoute, getWorkspaceProjectRoute } from "@/app/app-routes";
import { PageActions } from "@/app/components/PageChrome";
import { workspaceLabels } from "@/features/workspace/components/labels";
import { SessionsPane } from "@/features/workspace/components/SessionsPane";
import { SyncedProjectItem } from "@/features/workspace/components/synced-project-item/SyncedProjectItem";
import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { AlreadySyncedError } from "@/shared/hooks/lazify-store/use-workspace-projects";
import { sortByRecentlyOpened } from "@/shared/hooks/use-recent-projects";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { BodyText, CardTitle } from "@/shared/typography";
import { SearchInput } from "@/shared/ui/form/SearchInput";
import { LabelButton } from "@/shared/ui/LabelButton";
import { Toast } from "@/shared/ui/toast/Toast";

type ProjectSortKey = "recent" | "name";

interface WorkspacePageProps {
	syncedProjects: SyncedWorkspaceProject[];
	recentProjectPaths: string[];
	activeProjectPath: string | null;
	onSyncProject: (projectPath?: string | null) => Promise<SyncedWorkspaceProject | null>;
	onRemoveProject: (projectPath: string) => void;
}

export function WorkspacePage({
	syncedProjects,
	recentProjectPaths,
	activeProjectPath,
	onSyncProject,
	onRemoveProject,
}: Readonly<WorkspacePageProps>) {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const [syncingPaths, setSyncingPaths] = useState<ReadonlySet<string>>(new Set());
	const [syncError, setSyncError] = useState<{ title: string; message: string } | null>(null);
	const [searchQuery, setSearchQuery] = useState("");
	const [sortKey, setSortKey] = useState<ProjectSortKey>("recent");
	const hasSyncedProjects = syncedProjects.length > 0;

	const sortOptions: Array<{ id: ProjectSortKey; label: string }> = [
		{ id: "recent", label: t(translation.Workspace.SortByRecent) },
		{ id: "name", label: t(translation.Workspace.SortByName) },
	];

	const visibleProjects = useMemo(() => {
		const query = searchQuery.trim().toLowerCase();
		const matched = query
			? syncedProjects.filter(
					(project) =>
						project.projectName.toLowerCase().includes(query) || project.projectPath.toLowerCase().includes(query),
				)
			: syncedProjects;

		return sortKey === "name"
			? [...matched].sort((a, b) => a.projectName.localeCompare(b.projectName))
			: sortByRecentlyOpened(matched, recentProjectPaths);
	}, [syncedProjects, searchQuery, sortKey, recentProjectPaths]);

	const handleSyncProject = async (projectPath?: string | null) => {
		const syncKey = projectPath ?? "__new__";
		try {
			setSyncError(null);
			setSyncingPaths((current) => new Set(current).add(syncKey));
			await onSyncProject(projectPath);
		} catch (error) {
			setSyncError(
				error instanceof AlreadySyncedError
					? {
							title: t(translation.Workspace.AlreadySynced),
							message: t(translation.Workspace.AlreadySyncedDesc, { count: error.count }),
						}
					: {
							title: t(translation.Workspace.SyncFailed),
							message: errorMessage(error, t(translation.Workspace.SyncError)),
						},
			);
		} finally {
			setSyncingPaths((current) => new Set([...current].filter((path) => path !== syncKey)));
		}
	};

	return (
		<div className="@container flex flex-col gap-6">
			<PageActions>
				<LabelButton
					label={translation.Workspace.SyncProject}
					icon="refresh-circle"
					loading={syncingPaths.has("__new__")}
					disabled={syncingPaths.size > 0}
					onClick={() => void handleSyncProject()}
				/>
				<LabelButton
					label={translation.Workspace.AddNewProject}
					icon="plus"
					variant="accent"
					onClick={() => navigate(appRoute.initProject)}
				/>
			</PageActions>

			{syncError ? (
				<Toast title={syncError.title} message={syncError.message} onClose={() => setSyncError(null)} />
			) : null}

			{hasSyncedProjects ? (
				<>
					<div className="flex flex-wrap items-center gap-2">
						<SearchInput
							size="md"
							className="basis-full @lg:max-w-xs @lg:flex-[1_1_11rem]"
							label={t(translation.Workspace.SearchPlaceholder)}
							clearLabel={t(translation.GlobalTerm.ClearSearch)}
							value={searchQuery}
							onValueChange={setSearchQuery}
						/>

						<span className="text-xs tabular-nums text-muted">
							{t(translation.Agents.Projects)} {visibleProjects.length}
							{searchQuery.trim() && ` / ${syncedProjects.length}`}
						</span>
						<div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
							<span className="sr-only @2xl:not-sr-only @2xl:text-xs @2xl:text-muted">
								{t(translation.Workspace.SortLabel)}
							</span>
							<div className="flex flex-wrap items-center gap-1.5">
								{sortOptions.map((option) => (
									<button
										key={option.id}
										type="button"
										aria-pressed={sortKey === option.id}
										onClick={() => setSortKey(option.id)}
										className={clsx(
											"min-h-9 pointer-coarse:min-h-11 focus-visible:ring-2 focus-visible:ring-accent whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold leading-khmer transition-colors",
											sortKey === option.id ? "bg-accentSoft font-bold text-accent" : "text-muted hover:text-text",
										)}
									>
										{option.label}
									</button>
								))}
							</div>
						</div>
					</div>

					{visibleProjects.length > 0 ? (
						<div className="overflow-hidden rounded-xl border border-border bg-soft/50 divide-y divide-border">
							{visibleProjects.map((project) => {
								const isSyncing = syncingPaths.has(project.projectPath);

								return (
									<SyncedProjectItem
										key={project.id}
										active={project.projectPath === activeProjectPath}
										project={project}
										syncing={isSyncing}
										onOpen={(path) => navigate(getWorkspaceProjectRoute(path))}
										onRemove={onRemoveProject}
										onResync={(path) => void handleSyncProject(path)}
									/>
								);
							})}
						</div>
					) : (
						<div className="overflow-hidden rounded-xl border border-border bg-soft/50 px-3 py-3">
							<BodyText tone="muted">{t(translation.Workspace.NoSearchResults)}</BodyText>
							<button
								type="button"
								onClick={() => setSearchQuery("")}
								className="mt-3 text-sm font-semibold text-accent hover:underline"
							>
								{t(translation.GlobalTerm.ClearSearch)}
							</button>
						</div>
					)}
				</>
			) : (
				<div className="overflow-hidden rounded-xl border border-border bg-soft/50 px-3 py-3">
					<CardTitle className="text-sm">{t(translation.Workspace.EmptyTitle)}</CardTitle>
					<BodyText tone="muted" className="mt-1 text-xs">
						{workspaceLabels(i18n.language).emptyHint}
					</BodyText>
					<div className="mt-3 flex flex-wrap items-center gap-2">
						<LabelButton
							label={translation.Workspace.AddNewProject}
							variant="accent"
							onClick={() => navigate(appRoute.initProject)}
							className="pointer-coarse:min-h-11"
						/>
						<LabelButton
							label={translation.Workspace.SyncExisting}
							loading={syncingPaths.has("__new__")}
							disabled={syncingPaths.size > 0}
							onClick={() => void handleSyncProject()}
							className="pointer-coarse:min-h-11"
						/>
					</div>
				</div>
			)}

			<SessionsPane />
		</div>
	);
}
