import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useStoredList } from "@/features/prompts/hooks/use-stored-list";
import type { Task, TaskInput, TaskPriority, TaskStatus } from "@/shared/lib/tasks/types";

import { useTaskLabels } from "../components/labels";
import { keepEdits } from "../lib/task-fields";

const STATUSES: TaskStatus[] = ["todo", "doing", "done"];
const PRIORITIES: TaskPriority[] = ["low", "normal", "high"];

/** A status nothing groups by would hide the task, with no way to reach it. */
const readable = (task: Task): Task => ({
	...task,
	status: STATUSES.includes(task.status) ? task.status : "todo",
	priority: PRIORITIES.includes(task.priority) ? task.priority : "normal",
});

export function useTasks(projectPath: string) {
	const { taskGone } = useTaskLabels();
	const currentProject = useRef(projectPath);
	const [answer, setAnswer] = useState<{ projectPath: string; failed: boolean } | null>(null);

	useEffect(() => {
		currentProject.current = projectPath;
	}, [projectPath]);

	const read = useCallback(async (): Promise<Task[]> => {
		const answered = (failed: boolean) => {
			if (currentProject.current === projectPath) setAnswer({ projectPath, failed });
		};

		try {
			const found = projectPath ? await globalThis.lazify.listTasks(projectPath) : [];
			answered(false);
			return found;
		} catch (reason) {
			answered(true);
			throw reason;
		}
	}, [projectPath]);

	const { items, setItems, error, dismissError, refresh, change } = useStoredList(read);

	// Until the new project's list arrives, the last one's tasks are still here.
	const tasks = useMemo(
		() => items.filter((task) => task.projectPath === projectPath).map(readable),
		[items, projectPath],
	);

	const loading = answer?.projectPath !== projectPath;
	const failed = !loading && answer.failed;

	const create = useCallback((input: TaskInput) => change(() => globalThis.lazify.createTask(input)), [change]);

	/** Resolves to the task as stored. An agent can add its report while the task is open, so only what was edited is written over. */
	const update = useCallback(
		(task: Task, input: TaskInput) =>
			change(async () => {
				const stored = (await globalThis.lazify.listTasks(task.projectPath)).find(({ id }) => id === task.id);
				if (!stored) throw new Error(taskGone);

				const fields = keepEdits(input, task, stored);
				if (!(await globalThis.lazify.updateTask(task.id, { projectPath: task.projectPath, ...fields }))) {
					throw new Error(taskGone);
				}

				return readable({ ...stored, ...fields });
			}),
		[change, taskGone],
	);

	// Moved here first: the list reorders itself on status change, and waiting
	// for a round trip makes the checkbox feel broken.
	const setStatus = useCallback(
		async (id: string, status: TaskStatus) => {
			setItems((current) => current.map((task) => (task.id === id ? { ...task, status } : task)));

			const moved = await change(async () => {
				if (!(await globalThis.lazify.setTaskStatus(id, status))) throw new Error(taskGone);
				return true;
			});

			return moved !== null;
		},
		[change, setItems, taskGone],
	);

	const remove = useCallback(
		async (id: string) => (await change(() => globalThis.lazify.deleteTask(id))) !== null,
		[change],
	);

	return { tasks, loading, failed, error, dismissError, refresh, create, update, setStatus, remove };
}
