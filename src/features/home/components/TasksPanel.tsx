import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { Task } from "@/shared/lib/tasks/types";
import { CaptionText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";
import { SegmentedTabs, type SegmentedTab } from "@/shared/ui/SegmentedTabs";

import { HomeTaskRow } from "./HomeTaskRow";
import { TaskStatTiles } from "./TaskStatTiles";

export type TaskFilter = "open" | "all";

const FILTERS: SegmentedTab<TaskFilter>[] = [
	{ id: "open", label: translation.Home.FilterOpen },
	{ id: "all", label: translation.Home.FilterAll },
];

interface TasksPanelProps {
	tasks: Task[];
	shown: Task[];
	filter: TaskFilter;
	projectNames: Record<string, string>;
	onFilterChange: (filter: TaskFilter) => void;
	onAddTask: () => void;
	onOpenTask: (task: Task) => void;
	onCycleStatus: (task: Task) => void;
	onSendPrompt: (task: Task) => void;
	onOpenAgents: (task: Task) => void;
	onDeleteTask: (task: Task) => void;
}

export function TasksPanel({
	tasks,
	shown,
	filter,
	projectNames,
	onFilterChange,
	onAddTask,
	onOpenTask,
	onCycleStatus,
	onSendPrompt,
	onOpenAgents,
	onDeleteTask,
}: Readonly<TasksPanelProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex flex-col">
			{tasks.length > 0 && (
				<div className="px-4 pt-4">
					<TaskStatTiles tasks={tasks} />
				</div>
			)}

			<header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
				<SegmentedTabs tabs={FILTERS} active={filter} onSelect={onFilterChange} />
				{shown.length > 0 && (
					<LabelButton
						icon="plus"
						label={translation.Tasks.AddTask}
						variant="accent"
						className="min-h-8 whitespace-nowrap text-xs!"
						onClick={onAddTask}
					/>
				)}
			</header>

			<div className="flex flex-col">
				{shown.map((task) => (
					<HomeTaskRow
						key={task.id}
						task={task}
						projectName={projectNames[task.projectPath] ?? task.projectPath.split("/").at(-1) ?? ""}
						onOpen={() => onOpenTask(task)}
						onCycleStatus={() => onCycleStatus(task)}
						onSendPrompt={() => onSendPrompt(task)}
						onOpenAgents={() => onOpenAgents(task)}
						onDelete={() => onDeleteTask(task)}
					/>
				))}

				{shown.length === 0 ? (
					<div className="flex flex-wrap items-center gap-3 px-4 py-4">
						<UiIcon name={tasks.length ? "check-circle" : "journal-page"} className="size-5 shrink-0 text-muted" />
						<CaptionText tone="muted" className="flex-1 basis-36">
							{t(tasks.length > 0 && filter === "open" ? translation.Home.AllClear : translation.Tasks.Empty)}
						</CaptionText>
						<LabelButton
							icon="plus"
							label={translation.Tasks.AddTask}
							variant="accent"
							className="min-h-9 whitespace-nowrap text-sm!"
							onClick={onAddTask}
						/>
					</div>
				) : null}
			</div>
		</div>
	);
}
