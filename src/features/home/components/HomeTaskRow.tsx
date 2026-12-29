import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { homeLabels } from "@/features/home/labels";
import { priorityRule, StatusToggle } from "@/features/tasks/components/task-visuals";
import { translation } from "@/i18n/translation";
import type { Task } from "@/shared/lib/tasks/types";
import { BodyText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";

import { isOverdue } from "./TaskStatTiles";

const actionClass =
	"min-h-8 whitespace-nowrap border-0! bg-transparent! text-xs! normal-case! tracking-normal! hover:text-accent focus-visible:ring-2 focus-visible:ring-accent";

interface HomeTaskRowProps {
	task: Task;
	projectName: string;
	onOpen: () => void;
	onCycleStatus: () => void;
	onSendPrompt: () => void;
	onOpenAgents: () => void;
	onDelete: () => void;
}

export function HomeTaskRow({
	task,
	projectName,
	onOpen,
	onCycleStatus,
	onSendPrompt,
	onOpenAgents,
	onDelete,
}: Readonly<HomeTaskRowProps>) {
	const { t, i18n } = useTranslation();
	const done = task.status === "done";
	const overdue = isOverdue(task);

	return (
		<div
			className={clsx(
				"relative flex flex-wrap items-start gap-2 border-b border-border",
				"py-3.5 pl-4 pr-3 transition-colors last:border-b-0 hover:bg-text/2.5",
				done ? "text-muted" : "text-text",
			)}
		>
			<span aria-hidden className={clsx("absolute inset-y-0 left-0 w-1", priorityRule[task.priority])} />
			<StatusToggle status={task.status} onCycle={onCycleStatus} />

			<button
				type="button"
				onClick={onOpen}
				title={task.name}
				aria-label={[
					task.name,
					projectName,
					task.status === "doing" && t(translation.Tasks.StatusDoing),
					task.deadline,
					task.requirements.length > 0 && t(translation.Tasks.RequirementCount, { count: task.requirements.length }),
				]
					.filter(Boolean)
					.join(" ")}
				className="min-w-0 grow basis-52 rounded-md text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent/50"
			>
				<BodyText className={clsx("text-text! block truncate font-semibold", done && "line-through")}>
					{task.name}
				</BodyText>

				<span className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs leading-5 text-muted">
					<span className="max-w-full truncate" title={[projectName, task.projectPath].join("\n")}>
						{projectName}
					</span>
					{task.status === "doing" && (
						<span className="font-semibold text-accent">{t(translation.Tasks.StatusDoing)}</span>
					)}
					{task.priority !== "normal" && (
						<span>
							{t(translation.Tasks.Priority)}{" "}
							{t(task.priority === "high" ? translation.Tasks.PriorityHigh : translation.Tasks.PriorityLow)}
						</span>
					)}
					{task.deadline && (
						<span className={clsx(overdue && "font-semibold text-error")}>
							{t(overdue ? translation.Home.Overdue : translation.Tasks.Deadline)} {task.deadline}
						</span>
					)}
					{task.requirements.length > 0 && (
						<span>{t(translation.Tasks.RequirementCount, { count: task.requirements.length })}</span>
					)}
				</span>
			</button>

			<div className="ml-auto flex flex-wrap items-center justify-end gap-1">
				<LabelButton
					variant="accent"
					label={homeLabels(i18n.resolvedLanguage).send}
					accessibleName={t(translation.Tasks.SendPrompt)}
					onClick={onSendPrompt}
					className="min-h-8 whitespace-nowrap text-xs! focus-visible:ring-2 focus-visible:ring-accent"
				/>
				<LabelButton
					label={translation.Navigation.Agents}
					accessibleName={t(translation.Home.OpenInAgents)}
					onClick={onOpenAgents}
					className={actionClass}
				/>
				<IconButton
					icon="trash"
					title={t(translation.Tasks.DeleteTask)}
					tooltipSide="left"
					onClick={onDelete}
					className="size-8 hover:text-error! focus-visible:ring-2 focus-visible:ring-error"
				/>
			</div>
		</div>
	);
}
