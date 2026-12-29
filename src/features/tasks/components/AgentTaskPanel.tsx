import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { appRoute } from "@/app/app-routes";
import { translation } from "@/i18n/translation";
import type { Task, TaskStatus } from "@/shared/lib/tasks/types";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CaptionText, OverlineText, SectionTitle } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";

import { railPanelShell, type RailPanelVariant } from "../../agents/components/rail-panel-shell";
import { usePromptPresets } from "../../prompts";
import { useTaskEditor } from "../hooks/use-task-editor";
import { useTasks } from "../hooks/use-tasks";
import { DeleteTaskConfirm } from "./DeleteTaskConfirm";
import { useTaskLabels } from "./labels";
import { projectFolderName } from "./project-name";
import { SendTaskModal } from "./SendTaskModal";
import { TaskDetailModal } from "./TaskDetailModal";
import { TaskErrorToast } from "./TaskErrorToast";
import { TaskRow } from "./TaskRow";

interface AgentTaskPanelProps {
	projectPath: string;
	projects: SyncedWorkspaceProject[];
	variant?: RailPanelVariant;
	onClose: () => void;
}

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
	todo: "doing",
	doing: "done",
	done: "todo",
};

const GROUPS: TaskStatus[] = ["doing", "todo", "done"];

const groupLabel: Record<TaskStatus, string> = {
	doing: translation.Tasks.StatusDoing,
	todo: translation.Tasks.StatusTodo,
	done: translation.Tasks.StatusDone,
};

/**
 * The task list, beside the agents doing the work.
 *
 * A task can be written, ticked off or handed to the agent on screen without
 * leaving the page — this is where the work is, so it is where a task most
 * often gets added. Presets and context are the tool page's job.
 */
export function AgentTaskPanel({ projectPath, projects, variant = "rail", onClose }: Readonly<AgentTaskPanelProps>) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { presets } = usePromptPresets();
	const labels = useTaskLabels();
	const { tasks, loading, failed, error, dismissError, create, update, setStatus, remove, refresh } =
		useTasks(projectPath);
	// One editor for both jobs: `task` null is a task being written, a task is
	// one being worked on.
	const editor = useTaskEditor({ create, update, setStatus });
	const [sending, setSending] = useState<Task | null>(null);
	const [sentId, setSentId] = useState<string | null>(null);
	const [deleting, setDeleting] = useState<Task | null>(null);

	const markSent = (task: Task) => {
		setSentId(task.id);
		setTimeout(() => setSentId(null), 2000);
	};

	return (
		<aside className={railPanelShell(variant)}>
			<header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
				<div className="flex items-center gap-2">
					<SectionTitle className="text-base!">{t(translation.Tasks.Title)}</SectionTitle>
					{sentId ? <CaptionText className="text-accent!">{t(translation.Tasks.PromptSent)}</CaptionText> : null}
				</div>

				<IconButton
					icon="xmark"
					onClick={onClose}
					aria-label={t(translation.GlobalTerm.Close)}
					className="size-8 rounded-md! pointer-coarse:size-11"
				/>
			</header>

			<div className="min-h-0 flex-1 @container overflow-y-auto">
				{GROUPS.map((group) => {
					const inGroup = tasks.filter((task) => task.status === group);
					if (inGroup.length === 0) return null;

					return (
						<section key={group} className="divide-y divide-border">
							<OverlineText tone="muted" className="flex items-center justify-between bg-soft/50 px-3 py-2">
								{t(groupLabel[group])}
								<span className="tabular-nums">{inGroup.length}</span>
							</OverlineText>

							{inGroup.map((task) => (
								<TaskRow
									key={task.id}
									task={task}
									onSelect={() => editor.show(task)}
									onCycleStatus={() => void setStatus(task.id, NEXT_STATUS[task.status])}
									onSendPrompt={() => setSending(task)}
									onEdit={() => editor.show(task)}
									onDelete={() => setDeleting(task)}
								/>
							))}
						</section>
					);
				})}

				{tasks.length === 0 ? (
					<CaptionText tone="muted" className="block px-3 py-4">
						{failed
							? labels.readFailed
							: t(
									loading
										? translation.GlobalTerm.Loading
										: projectPath
											? translation.Tasks.Empty
											: translation.Tasks.SyncFirst,
								)}
					</CaptionText>
				) : null}
			</div>

			<SendTaskModal
				open={sending !== null}
				task={sending}
				onSent={() => {
					if (sending) markSent(sending);
					// Sending starts the task; the list picks that up here.
					void refresh();
				}}
				onClose={() => setSending(null)}
			/>

			<TaskDetailModal
				open={editor.open}
				task={editor.task}
				projects={projects}
				projectPath={projectPath}
				projectName={projectFolderName(projectPath)}
				presets={presets}
				onSetStatus={(status) => void editor.move(status)}
				onDeleteTask={() => setDeleting(editor.task)}
				onSaveTask={editor.save}
				onSent={() => {
					editor.close();
					void refresh();
				}}
				onClose={editor.close}
			/>

			{/* After the task's own modal, so the question opens on top of it. */}
			<DeleteTaskConfirm
				task={deleting}
				onConfirm={(task) => {
					setDeleting(null);
					void remove(task.id).then((removed) => {
						if (removed) editor.closeTask(task.id);
					});
				}}
				onCancel={() => setDeleting(null)}
			/>

			<TaskErrorToast error={error} onClose={dismissError} />

			<footer className="@container border-t border-border p-2">
				<div className="flex flex-col gap-2 @min-[22rem]:flex-row">
					<LabelButton
						label={translation.Tasks.AddTask}
						variant="accent"
						onClick={() => editor.show(null)}
						disabled={!projectPath}
						className="h-8! justify-center @min-[22rem]:flex-1 pointer-coarse:min-h-11"
					/>
					<LabelButton
						label={translation.Tasks.OpenBuilder}
						onClick={() => navigate(appRoute.toolsPromptBuilder)}
						className="h-8! justify-center @min-[22rem]:flex-1 pointer-coarse:min-h-11"
					/>
				</div>
			</footer>
		</aside>
	);
}
