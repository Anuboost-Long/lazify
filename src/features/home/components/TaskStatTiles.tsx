import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { formatDate } from "@/shared/hooks/use-date-time-format";
import type { Task } from "@/shared/lib/tasks/types";
import { CaptionText, SectionTitle } from "@/shared/typography";
import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";

interface TaskStatTilesProps {
	tasks: Task[];
}

interface Tile {
	id: string;
	label: string;
	icon: UiIconName;
	count: number;
	tone: string;
}

/** Overdue means a deadline in the past on something still open. */
export function isOverdue(task: Task): boolean {
	if (!task.deadline || task.status === "done") return false;
	// Compared as days: a deadline read as a Date is midnight in UTC, which is still the day before in the Americas.
	return task.deadline < formatDate(new Date(), "YYYY-MM-DD");
}

export function TaskStatTiles({ tasks }: Readonly<TaskStatTilesProps>) {
	const { t } = useTranslation();
	const done = tasks.filter((task) => task.status === "done").length;
	const completion = tasks.length === 0 ? 0 : Math.round((done / tasks.length) * 100);

	const tiles: Tile[] = [
		{
			id: "doing",
			label: translation.Tasks.StatusDoing,
			icon: "play",
			count: tasks.filter((task) => task.status === "doing").length,
			tone: "text-accent",
		},
		{
			id: "todo",
			label: translation.Tasks.StatusTodo,
			icon: "journal-page",
			count: tasks.filter((task) => task.status === "todo").length,
			tone: "text-text",
		},
		{
			id: "overdue",
			label: translation.Home.Overdue,
			icon: "warning-triangle",
			count: tasks.filter(isOverdue).length,
			tone: "text-error",
		},
	];

	return (
		<div className="flex flex-wrap items-center gap-4">
			<div className="flex grow items-center gap-3">
				<div
					role="img"
					aria-label={`${completion}% ${t(translation.Tasks.StatusDone)}`}
					className="grid size-20 shrink-0 place-items-center rounded-full"
					style={{ background: `conic-gradient(rgb(var(--lz-accent)) ${completion}%, rgb(var(--lz-text) / 0.1) 0)` }}
				>
					<span className="grid size-17 place-items-center rounded-full bg-soft text-lg font-semibold tabular-nums text-text">
						{completion}%
					</span>
				</div>
				<div>
					<SectionTitle className="tabular-nums">
						{done} / {tasks.length}
					</SectionTitle>
					<CaptionText tone="muted">{t(translation.Tasks.StatusDone)}</CaptionText>
				</div>
			</div>
			<div className="grid grow basis-64 grid-cols-3">
				{tiles.map((tile) => (
					<div key={tile.id} className="flex min-w-0 flex-col px-1">
						<div className={clsx("flex items-center gap-2", tile.tone)}>
							<UiIcon name={tile.icon} filled={tile.count > 0} className="h-4 w-4 shrink-0" />
							<span className="text-lg font-semibold tabular-nums">{tile.count}</span>
						</div>
						<CaptionText tone="muted" className="mt-1 leading-5">
							{t(tile.label)}
						</CaptionText>
					</div>
				))}
			</div>
		</div>
	);
}
