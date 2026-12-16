import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { formatDate, formatTime, useDateTimeFormat } from "@/shared/hooks/use-date-time-format";
import { getTechIconName } from "@/shared/lib/icon-map";
import { formatStackLabel } from "@/shared/lib/stack-label";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { BodyText, CardTitle } from "@/shared/typography";
import { CardShapes } from "@/shared/ui/card/CardShapes";
import { SheetStack } from "@/shared/ui/card/SheetStack";
import { IconButton } from "@/shared/ui/IconButton";
import DevIcon from "@/shared/ui/icons/DevIcon";
import UiIcon from "@/shared/ui/icons/UiIcon";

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
	const formattedSyncedAt = `${formatDate(syncedAt, dateFormat)} ${formatTime(syncedAt, timeFormat)}`;

	return (
		<article
			className={clsx(
				"group relative cursor-pointer overflow-hidden border-b border-border px-4 py-2.5 sm:px-4",
				"transition-colors duration-150 hover:bg-text/3",
				active && "bg-accent/6 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-accent",
			)}
		>
			<CardShapes variant={0} className="opacity-15 transition-opacity group-hover:opacity-30" />
			<button
				type="button"
				onClick={() => onOpen(project.projectPath)}
				aria-label={`Open ${project.projectName}`}
				className="absolute inset-0 z-10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
			/>

			<div className="relative flex items-center gap-3 sm:gap-4">
				<SheetStack
					active={active}
					size="sm"
					icon={<DevIcon name={getTechIconName(project.stack)} className="text-sm" />}
				/>

				<div className="min-w-0 flex-1">
					<CardTitle className="truncate text-base leading-5">{project.projectName}</CardTitle>
					<BodyText className="mt-0.5 truncate text-xs text-muted sm:text-sm">{project.projectPath}</BodyText>
				</div>

				<div className="relative z-20 flex shrink-0 items-center gap-1">
					<button
						type="button"
						aria-label={t(translation.Workspace.Resync)}
						disabled={syncing}
						onClick={(e) => {
							e.stopPropagation();
							onResync(project.projectPath);
						}}
						className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-text transition-colors hover:bg-accentSoft hover:text-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent/70 disabled:cursor-not-allowed disabled:opacity-60"
					>
						<UiIcon name="refresh-circle" className={syncing ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
						<span className="hidden sm:inline">{t(translation.Workspace.Resync)}</span>
					</button>
					<IconButton
						icon="xmark"
						iconClassName="h-4 w-4"
						// Above the stretched open button, so removing never opens.
						onClick={(e) => {
							e.stopPropagation();
							onRemove(project.projectPath);
						}}
						aria-label={`Remove ${project.projectName}`}
						title={`Remove ${project.projectName}`}
						className="h-8 w-8 rounded-lg text-muted hover:bg-error/10 hover:text-error focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-error/70"
					/>
				</div>
			</div>

			<div className="relative mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 pl-11 sm:pl-12">
				<div className="flex flex-wrap items-center gap-1.5">
					<span className="border border-border bg-soft px-2 py-0.5 text-xs font-medium text-accent">
						{formatStackLabel(project.stack)}
					</span>
					{project.metaFramework ? (
						<span className="border border-border bg-soft px-2 py-0.5 text-xs font-medium text-muted">
							{formatStackLabel(project.metaFramework)}
						</span>
					) : null}
					<span className="border border-border bg-soft px-2 py-0.5 text-xs font-medium text-muted">
						{formatStackLabel(project.packageManager)}
					</span>
				</div>
				<span className="text-xs font-medium text-muted sm:border-l sm:border-border sm:pl-2">
					{t(translation.Workspace.LastSynced)} {formattedSyncedAt}
				</span>
			</div>
		</article>
	);
}
