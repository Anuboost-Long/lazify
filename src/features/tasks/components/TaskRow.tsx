import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { Task } from "@/shared/lib/tasks/types";
import { CaptionText, SmallText } from "@/shared/typography";
import { parseIsoDate } from "@/shared/ui/date/calendar-grid";
import { IconButton } from "@/shared/ui/IconButton";

import { StatusToggle } from "./task-visuals";
import { priorityLabel } from "./TaskMetaFields";

interface TaskRowProps {
	task: Task;
	selected?: boolean;
	onSelect?: () => void;
	onCycleStatus: () => void;
	/** Hands the task's prompt to the agent on screen. Absent where none is. */
	onSendPrompt?: () => void;
	onEdit?: () => void;
	onDelete?: () => void;
}

/** Overdue is worth colouring; a date on its own is not. */
function overdue(deadline: string, done: boolean): boolean {
	const due = parseIsoDate(deadline.slice(0, 10));
	return !done && due !== null && due < new Date(new Date().toDateString());
}

export function TaskRow({
	task,
	selected = false,
	onSelect,
	onCycleStatus,
	onSendPrompt,
	onEdit,
	onDelete,
}: Readonly<TaskRowProps>) {
	const { t } = useTranslation();
	const done = task.status === "done";

	const late = task.deadline && overdue(task.deadline, done);

	return (
		<div
			className={clsx(
				"group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 px-2 py-1.5",
				"@min-[34rem]:grid-cols-[auto_minmax(0,1fr)_auto_auto]",
				selected ? "bg-accent/8" : "hover:bg-text/4",
			)}
		>
			<StatusToggle status={task.status} onCycle={onCycleStatus} compact />
			<button
				type="button"
				onClick={onSelect}
				title={task.name}
				className="min-w-0 rounded-md text-left focus-visible:outline-2 focus-visible:outline-accent pointer-coarse:min-h-11"
			>
				<SmallText className={clsx("block truncate font-semibold text-text!", done && "line-through")}>
					{task.name}
				</SmallText>
			</button>

			<div className="col-start-2 col-end-4 row-start-2 flex flex-wrap items-center gap-x-3 @min-[34rem]:col-start-3 @min-[34rem]:row-start-1 @min-[34rem]:grid @min-[34rem]:grid-cols-[4rem_7rem_7rem]">
				<CaptionText className={task.priority === "high" ? "font-semibold text-text!" : undefined}>
					{t(priorityLabel[task.priority])}
				</CaptionText>
				{task.requirements.length > 0 ? (
					<CaptionText>{t(translation.Tasks.RequirementCount, { count: task.requirements.length })}</CaptionText>
				) : null}
				{task.deadline ? (
					<CaptionText tone={late ? "error" : "muted"} className="col-start-3 tabular-nums">
						{late ? `${t(translation.Home.Overdue)} ` : ""}
						{task.deadline}
					</CaptionText>
				) : null}
			</div>

			<div className="flex items-center [&_button]:size-7 [&_button]:rounded-md! pointer-coarse:[&_button]:size-11">
				{onSendPrompt ? (
					<IconButton
						icon="sparks"
						tooltipSide="left"
						onClick={onSendPrompt}
						aria-label={t(translation.Tasks.SendPrompt)}
					/>
				) : null}
				{onEdit ? <IconButton icon="edit" onClick={onEdit} aria-label={t(translation.GlobalTerm.Rename)} /> : null}
				{onDelete ? (
					<IconButton
						icon="trash"
						onClick={onDelete}
						aria-label={t(translation.GlobalTerm.Delete)}
						className="hover:text-error!"
					/>
				) : null}
			</div>
		</div>
	);
}
