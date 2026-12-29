import type { MonitorPanel } from "../../hooks/use-monitor-panels";
import { sendWorkerInput } from "../swarm/swarm-input";
import type { SessionPort, TaskPort } from "./ports";

const FRESH_SESSION_MS = 20_000;

type StartSession = (input: {
	kind: "agent";
	sourceId: string;
	projectPath: string;
	accountId?: string;
	title?: string;
	resumeSessionId?: string;
}) => Promise<string | null>;

export function createSessionPort(panels: () => readonly MonitorPanel[], start: StartSession): SessionPort {
	const startedAt = new Map<string, number>();
	return {
		list: () =>
			panels()
				.filter((panel) => panel.kind === "agent")
				.map((panel) => ({
					runId: panel.runId,
					projectPath: panel.projectPath,
					projectName: panel.projectName,
					sourceId: panel.sourceId,
					title: panel.displayName,
					exited: panel.exited,
					swarmRole: panel.swarmRole,
					sessionId: panel.sessionId,
				})),
		backlog: async (runId) => (await globalThis.lazify.ptyBacklog(runId)).data,
		write: (runId, text, valid) => sendWorkerInput(runId, text.replace(/\n$/, ""), false, valid),
		paste: (runId, text) => {
			const justStarted = Date.now() - (startedAt.get(runId) ?? 0) < FRESH_SESSION_MS;
			return sendWorkerInput(runId, text, justStarted);
		},
		start: async ({ projectPath, agentId, accountId, title, resumeSessionId }) => {
			const runId = await start({ kind: "agent", sourceId: agentId, projectPath, accountId, title, resumeSessionId });
			if (runId) startedAt.set(runId, Date.now());
			return runId;
		},
	};
}

export const taskPort: TaskPort = {
	list: (projectPath) => (projectPath ? globalThis.lazify.listTasks(projectPath) : globalThis.lazify.listAllTasks()),
	get: async (id) => (await globalThis.lazify.listAllTasks()).find((task) => task.id === id) ?? null,
	create: (input) => globalThis.lazify.createTask(input),
	update: (id, input) => globalThis.lazify.updateTask(id, input),
	setStatus: (id, status) => globalThis.lazify.setTaskStatus(id, status, "auto"),
	buildPrompt: async (taskId) => {
		const built = await globalThis.lazify.buildTaskPrompt(taskId);
		return built ? { prompt: built.prompt, presetId: built.presetId } : null;
	},
	recordRun: (input) => globalThis.lazify.recordTaskRun(input),
	runs: (taskId) => globalThis.lazify.listTaskRuns(taskId),
};
