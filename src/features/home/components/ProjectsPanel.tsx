import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { homeLabels } from "@/features/home/labels";
import { translation } from "@/i18n/translation";
import { formatDate, useDateTimeFormat } from "@/shared/hooks/use-date-time-format";
import { formatStackLabel } from "@/shared/lib/stack-label";
import type { Task } from "@/shared/lib/tasks/types";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CaptionText } from "@/shared/typography";
import { ProjectStackIcon } from "@/shared/ui/icons/ProjectStackIcon";
import UiIcon from "@/shared/ui/icons/UiIcon";

interface ProjectsPanelProps {
	projects: SyncedWorkspaceProject[];
	tasks: Task[];
	activeProjectPath: string | null;
	onOpenProject: (projectPath: string) => void;
	onOpenWorkspace: () => void;
}

export function ProjectsPanel({
	projects,
	tasks,
	activeProjectPath,
	onOpenProject,
	onOpenWorkspace,
}: Readonly<ProjectsPanelProps>) {
	const { t, i18n } = useTranslation();
	const { dateFormat } = useDateTimeFormat();

	return (
		<div className="flex min-h-full flex-col">
			{projects.length > 0 ? (
				<div className="divide-y divide-border">
					{projects.map((project) => {
						const projectTasks = tasks.filter((task) => task.projectPath === project.projectPath);
						const done = projectTasks.filter((task) => task.status === "done").length;
						const progress = projectTasks.length === 0 ? 0 : Math.round((done / projectTasks.length) * 100);
						const stackLabel = formatStackLabel(project.stack ?? "unknown");
						const stack = [stackLabel, project.packageManager, project.nodeVersion && "Node " + project.nodeVersion]
							.filter(Boolean)
							.join(" · ");
						const syncedAt = new Date(project.lastSyncedAt);
						const lastSynced = [
							t(translation.Workspace.LastSynced),
							Number.isNaN(syncedAt.getTime()) ? "—" : formatDate(syncedAt, dateFormat),
						].join(" ");
						const active = project.projectPath === activeProjectPath;

						return (
							<button
								key={project.id}
								title={[project.projectName, project.projectPath, stack].join("\n")}
								aria-label={project.projectName + " " + stackLabel + " " + progress + "%"}
								type="button"
								onClick={() => onOpenProject(project.projectPath)}
								className={clsx(
									"flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors",
									"hover:bg-text/5",
									"focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50",
								)}
							>
								<ProjectStackIcon stack={project.stack} />
								<span className="min-w-0 flex-1">
									<span className="block truncate text-sm font-semibold text-text">{project.projectName}</span>
									<CaptionText tone="muted" className="mt-1 block truncate">
										{stack}
									</CaptionText>
									<CaptionText tone="muted" title={lastSynced} className="block truncate">
										{lastSynced}
									</CaptionText>
								</span>

								<span className="max-w-32 shrink-0 text-right">
									{active && (
										<span className="block text-xs font-semibold text-accent">
											{homeLabels(i18n.resolvedLanguage).active}
										</span>
									)}
									{projectTasks.length > 0 && (
										<>
											<span className="block text-xs leading-5 text-muted">
												{done}/{projectTasks.length} {t(translation.Tasks.StatusDone)}
											</span>
											<span className="text-xs font-semibold tabular-nums text-text">{progress}%</span>
											<span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-text/10">
												<span style={{ width: `${progress}%` }} className="block h-full rounded-full bg-text/60" />
											</span>
										</>
									)}
								</span>
							</button>
						);
					})}
				</div>
			) : (
				<div className="flex items-center gap-3 px-4 py-4">
					<UiIcon name="folder-plus" className="size-5 shrink-0 text-muted" />
					<CaptionText tone="muted">{t(translation.Workspace.NoSyncedYet)}</CaptionText>
				</div>
			)}

			<button
				type="button"
				onClick={onOpenWorkspace}
				className={clsx(
					projects.length > 0 ? "mt-auto" : "text-accent!",
					"flex w-full items-center justify-between border-t border-border px-4 py-3",
					"text-xs font-semibold text-muted transition-colors hover:bg-text/5 hover:text-text",
					"focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50",
				)}
			>
				{t(translation.Navigation.Workspace)}
				<UiIcon name="arrow-right" className="h-3.5 w-3.5" />
			</button>
		</div>
	);
}
