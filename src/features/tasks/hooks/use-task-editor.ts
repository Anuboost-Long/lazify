import { useRef, useState } from "react";

import type { Task, TaskInput, TaskStatus } from "@/shared/lib/tasks/types";

import type { useTasks } from "./use-tasks";

type TaskChanges = Pick<ReturnType<typeof useTasks>, "create" | "update" | "setStatus">;

/**
 * The one task being worked on: null while it is being written, then the task
 * it was saved as. `open` is separate so null stays meaningful.
 */
export function useTaskEditor({ create, update, setStatus }: TaskChanges) {
	const [editor, setEditor] = useState<{ open: boolean; task: Task | null }>({ open: false, task: null });
	const opening = useRef(0);
	const { task } = editor;

	const turnTo = (next: typeof editor) => {
		opening.current += 1;
		setEditor(next);
	};

	const showStatus = (id: string, status: TaskStatus) =>
		setEditor((current) => (current.task?.id === id ? { ...current, task: { ...current.task, status } } : current));

	return {
		...editor,
		show: (next: Task | null) => turnTo({ open: true, task: next }),
		close: () => turnTo({ open: false, task: null }),
		closeTask: (id: string) =>
			setEditor((current) => (current.task?.id === id ? { open: false, task: null } : current)),
		save: async (input: TaskInput): Promise<boolean> => {
			const thisOpening = opening.current;
			const saved = await (task ? update(task, input) : create(input));

			// The user may have moved on to another task while this one was being saved.
			if (saved && opening.current === thisOpening) setEditor((current) => ({ ...current, task: saved }));

			return saved !== null;
		},
		move: async (status: TaskStatus) => {
			if (!task) return;
			showStatus(task.id, status);
			showStatus(task.id, (await setStatus(task.id, status)) ? status : task.status);
		},
	};
}
