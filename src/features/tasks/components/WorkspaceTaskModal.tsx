import { useState } from "react";

import type { Task } from "@/shared/lib/tasks/types";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

import { usePromptPresets } from "../../prompts";
import { useTaskEditor } from "../hooks/use-task-editor";
import { useTasks } from "../hooks/use-tasks";
import { DeleteTaskConfirm } from "./DeleteTaskConfirm";
import { projectFolderName } from "./project-name";
import { TaskDetailModal } from "./TaskDetailModal";
import { TaskErrorToast } from "./TaskErrorToast";

interface WorkspaceTaskModalProps {
	open: boolean;
	projectPath: string;
	projects: SyncedWorkspaceProject[];
	onClose: () => void;
}

/** Adds a task from the project's own page, where the work is being looked at. */
export function WorkspaceTaskModal({ open, projectPath, projects, onClose }: Readonly<WorkspaceTaskModalProps>) {
	const { presets } = usePromptPresets();
	const { error, dismissError, remove, ...changes } = useTasks(projectPath);
	const editor = useTaskEditor(changes);
	const [deleting, setDeleting] = useState<Task | null>(null);

	const close = () => {
		editor.close();
		onClose();
	};

	return (
		<>
			<TaskDetailModal
				open={open}
				task={editor.task}
				projects={projects}
				projectPath={projectPath}
				projectName={projectFolderName(projectPath)}
				presets={presets}
				onSaveTask={editor.save}
				onSetStatus={(status) => void editor.move(status)}
				onDeleteTask={() => setDeleting(editor.task)}
				onSent={close}
				onClose={close}
			/>

			<DeleteTaskConfirm
				task={deleting}
				onConfirm={(task) => {
					setDeleting(null);
					void remove(task.id).then((removed) => {
						if (removed) close();
					});
				}}
				onCancel={() => setDeleting(null)}
			/>

			<TaskErrorToast error={error?.during === "change" ? error : null} onClose={dismissError} />
		</>
	);
}
