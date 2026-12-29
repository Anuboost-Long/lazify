import clsx from "clsx";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { PromptPreset } from "@/features/prompts/lib/types";
import { translation } from "@/i18n/translation";
import type { Task, TaskInput, TaskStatus } from "@/shared/lib/tasks/types";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CaptionText, OverlineText, SectionTitle, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";
import { ProjectPickerModal } from "@/shared/ui/project-picker/ProjectPickerModal";

import { TaskDetailPane } from "./TaskDetailPane";

interface TaskDetailModalProps {
	open: boolean;
	task: Task | null;
	projectPath: string;
	projectName: string;
	projects: SyncedWorkspaceProject[];
	presets: PromptPreset[];
	/** Resolves to false when nothing was saved. */
	onSaveTask: (input: TaskInput) => void | Promise<boolean>;
	onSetStatus: (status: TaskStatus) => void;
	/** Asks first, so the modal stays until the caller has deleted the task and closes it. */
	onDeleteTask: () => void;
	onSent: () => void;
	onClose: () => void;
}

/**
 * A task and the prompt it becomes, opened from wherever its list is.
 *
 * The list stays a list; this is where the task is actually worked on — fields
 * on the left, the exact text an agent will receive on the right. Writing a new
 * one happens here too, with `task` null until it is saved: one place to learn,
 * and a task is worth seeing as a prompt from the moment it is written.
 */
export function TaskDetailModal(props: Readonly<TaskDetailModalProps>) {
	const { open, task, projectPath, projects, onClose } = props;
	const [selectedProjectPath, setSelectedProjectPath] = useState(projectPath);
	const [pickingProject, setPickingProject] = useState(false);

	useEffect(() => {
		if (!open) return;

		setSelectedProjectPath(task?.projectPath ?? projectPath);
		setPickingProject(false);
	}, [open, projectPath, task?.id, task?.projectPath]);

	const selectedProjectName =
		projects.find((project) => project.projectPath === selectedProjectPath)?.projectName ?? props.projectName;

	return (
		<>
			<BaseModal open={open} cancellable={!pickingProject} onClose={onClose}>
				{open ? (
					<DetailCard
						{...props}
						projectPath={selectedProjectPath}
						projectName={selectedProjectName}
						onPickProject={() => setPickingProject(true)}
					/>
				) : null}
			</BaseModal>

			<ProjectPickerModal
				open={open && pickingProject}
				projects={projects}
				selectedPath={selectedProjectPath}
				title={translation.PromptBuilder.ChooseProject}
				emptyMessage={translation.Tasks.SyncFirst}
				onSelect={setSelectedProjectPath}
				onClose={() => setPickingProject(false)}
			/>
		</>
	);
}

type DetailCardProps = TaskDetailModalProps & { onPickProject: () => void };

function DetailCard({
	task,
	projectPath,
	projectName,
	presets,
	onSaveTask,
	onSetStatus,
	onDeleteTask,
	onSent,
	onClose,
	onPickProject,
}: Readonly<DetailCardProps>) {
	const { t } = useTranslation();

	return (
		<div
			className={clsx(
				"flex h-[min(820px,90vh)] w-[min(1180px,94vw)] flex-col overflow-hidden",
				"rounded-xl border border-border bg-bg shadow-lg",
			)}
		>
			<header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
				<div className="min-w-0">
					<SectionTitle title={task?.name} className="truncate text-lg!">
						{task ? task.name : t(translation.Tasks.AddTask)}
					</SectionTitle>
					{task ? (
						<CaptionText tone="muted" title={projectName} className="block truncate">
							{projectName}
						</CaptionText>
					) : null}
				</div>

				<IconButton
					icon="xmark"
					onClick={onClose}
					aria-label={t(translation.GlobalTerm.Close)}
					className="size-8 shrink-0 rounded-md! pointer-coarse:size-11"
				/>
			</header>

			<div className="flex min-h-0 flex-1 flex-col px-4 py-3">
				{!task ? (
					<div className="mb-3 flex shrink-0 items-center gap-3">
						<OverlineText tone="muted">{t(translation.Tasks.Project)}</OverlineText>
						<button
							type="button"
							onClick={onPickProject}
							className={clsx(
								"flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-border bg-soft/50 px-3 py-2 text-left",
								"hover:bg-text/5 focus-visible:outline-2 focus-visible:outline-accent",
							)}
						>
							<span className="min-w-0 flex-1">
								<SmallText title={projectName} className="text-text! block truncate font-semibold">
									{projectName || t(translation.Tasks.NoProject)}
								</SmallText>
								{projectPath ? (
									<CaptionText tone="muted" title={projectPath} className="block truncate font-mono">
										{projectPath}
									</CaptionText>
								) : null}
							</span>
							<SmallText className="shrink-0 font-semibold text-text!">
								{t(translation.PromptBuilder.ChooseProject)}
							</SmallText>
						</button>
					</div>
				) : null}

				<TaskDetailPane
					task={task}
					projectPath={projectPath}
					projectName={projectName}
					presets={presets}
					onSaveTask={onSaveTask}
					onSetStatus={onSetStatus}
					onDeleteTask={onDeleteTask}
					onSent={() => {
						onSent();
						onClose();
					}}
				/>
			</div>
		</div>
	);
}
