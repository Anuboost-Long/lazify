import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { formatDate, formatTime, useDateTimeFormat } from "@/shared/hooks/use-date-time-format";
import { formatStackLabel } from "@/shared/lib/stack-label";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { BodyText, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { ProjectStackIcon } from "@/shared/ui/icons/ProjectStackIcon";

interface SyncedProjectItemProps {
	active: boolean;
	project: SyncedWorkspaceProject;
	syncing: boolean;
	onOpen: (projectPath: string) => void;
	onRemove: (projectPath: string) => void;
	onResync: (projectPath: string) => void;
}

export function SyncedProjectItem({
	active,
	project,
	syncing,
	onOpen,
	onRemove,
	onResync,
}: Readonly<SyncedProjectItemProps>) {
	const { t } = useTranslation();
	const { dateFormat, timeFormat } = useDateTimeFormat();
	const syncedAt = new Date(project.lastSyncedAt);
	const syncedDate = Number.isNaN(syncedAt.getTime()) ? "—" : formatDate(syncedAt, dateFormat);
	const facts = [
		formatStackLabel(project.metaFramework ?? project.stack),
		formatStackLabel(project.packageManager),
		project.nodeVersion && `Node ${project.nodeVersion}`,
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<article
			className={clsx(
				"relative flex items-center gap-2 px-3 @sm:gap-4 py-3",
				"transition-colors duration-150",
				active ? "inset-ring-1 inset-ring-accent/40 bg-accent/6" : "hover:bg-text/3",
			)}
		>
			<button
				type="button"
				onClick={() => onOpen(project.projectPath)}
				title={`${project.projectName}\n${project.projectPath}`}
				aria-current={active || undefined}
				aria-label={`Open ${project.projectName}`}
				className="absolute inset-0 z-10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
			/>

			<ProjectStackIcon stack={project.stack} />

			<div className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-1 @lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,1fr)] @3xl:gap-x-6 @3xl:grid-cols-[minmax(0,1fr)_14rem_minmax(0,12rem)]">
				<div className="min-w-0">
					<BodyText className="truncate font-semibold">{project.projectName}</BodyText>
					<SmallText className="block truncate text-xs text-muted">{project.projectPath}</SmallText>
				</div>
				<SmallText title={facts} className="block truncate text-xs text-muted">
					{facts}
				</SmallText>
				<SmallText
					title={syncedDate === "—" ? undefined : `${syncedDate} ${formatTime(syncedAt, timeFormat)}`}
					className="block truncate text-xs tabular-nums text-muted"
				>
					{t(translation.Workspace.LastSynced)} {syncedDate}
				</SmallText>
			</div>

			{/* Above the stretched open button, so neither action opens the project. */}
			<div className="relative z-20 flex shrink-0 items-center gap-1">
				<IconButton
					icon="refresh-circle"
					iconClassName={clsx("h-4 w-4", syncing && "motion-safe:animate-spin")}
					aria-busy={syncing}
					disabled={syncing}
					onClick={() => onResync(project.projectPath)}
					aria-label={t(translation.Workspace.Resync)}
					title={t(translation.Workspace.Resync)}
					className="h-8 w-8 pointer-coarse:size-11 rounded-lg text-muted hover:text-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent/70"
				/>
				<IconButton
					icon="xmark"
					iconClassName="h-4 w-4"
					disabled={syncing}
					onClick={() => onRemove(project.projectPath)}
					aria-label={`Remove ${project.projectName}`}
					title={`Remove ${project.projectName}`}
					className="h-8 w-8 pointer-coarse:size-11 rounded-lg text-muted hover:bg-error/10 hover:text-error focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-error/70"
				/>
			</div>
		</article>
	);
}
