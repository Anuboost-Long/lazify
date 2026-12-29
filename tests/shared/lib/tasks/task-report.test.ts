import { beforeEach, expect, it, vi } from "vitest";

import { createNodeStorage } from "../../../platform/node-storage";

const storage = createNodeStorage();
vi.mock("@chain/sdk", () => ({ desktop: { storage } }));

const { codeInPrompt, completionRequest, newCompletionCode, watchedTaskRun } =
	await import("@/shared/lib/tasks/task-completion");
const { recordRun } = await import("@/shared/lib/tasks/run-store");
const { reportTaskDone } = await import("@/shared/lib/tasks/task-report");
const { createTask, getTask } = await import("@/shared/lib/tasks/task-store");

let taskId = "";
beforeEach(async () => {
	const task = await createTask({
		projectPath: "/p",
		name: "Add login",
		description: "",
		requirements: [],
		notes: "",
		presetId: null,
		priority: "normal",
		deadline: null,
	});
	taskId = task.id;
});

const run = (generatedPrompt: string, agentRunId: string) =>
	recordRun({ taskId, agentRunId, agentLabel: "Claude", presetId: null, generatedPrompt });

it("waits for this run's code when the task text quotes an earlier prompt", async () => {
	const [earlier, current] = [newCompletionCode(), newCompletionCode()];
	const prompt = `Redo this: ${completionRequest(earlier)}${completionRequest(current)}`;

	await run(prompt, "pty-1");

	expect(codeInPrompt(prompt)).toBe(current);
	expect(watchedTaskRun("pty-1")?.code).toBe(current);
});

it("keeps a long report readable when an emoji sits where it is cut", async () => {
	const { id } = await run("Do it", "pty-2");

	await reportTaskDone({ taskId, runRecordId: id, agentRunId: "pty-2", code: "" }, `${"a".repeat(279)}🚀 done`);

	const task = await getTask(taskId);
	expect(task?.status).toBe("done");
	expect(task?.notes).toBe(`Agent report: ${"a".repeat(279)}`);
});
