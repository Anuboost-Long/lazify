import { cutText } from "@/shared/lib/cut-text";

import { completeRun } from "./run-store";
import type { WatchedTaskRun } from "./task-completion";
import { getTask, setTaskStatus, updateTask } from "./task-store";

/** The agent said its task is finished: move the task to done and keep what it said. */
export async function reportTaskDone({ taskId, runRecordId }: WatchedTaskRun, summary: string) {
	await completeRun(runRecordId);
	const task = await getTask(taskId);
	if (!task) return;
	const line = summary.trim() ? `Agent report: ${cutText(summary.trim(), 280)}` : "Agent report: marked itself done.";
	await updateTask(taskId, { ...task, notes: task.notes ? `${task.notes}\n\n${line}` : line });
	await setTaskStatus(taskId, "done", "auto");
}
