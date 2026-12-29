import type { Task, TaskAgentRun, TaskAgentRunInput, TaskInput, TaskStatus } from "@/shared/lib/tasks/types";

export interface SessionInfo {
	runId: string;
	projectPath: string;
	projectName: string;
	sourceId: string;
	title: string;
	exited: boolean;
	swarmRole?: "leader" | "worker";
	sessionId?: string;
}

export interface SessionPort {
	list(): SessionInfo[];
	backlog(runId: string): Promise<string>;
	write(runId: string, text: string, valid: () => boolean): Promise<boolean>;
	/** Resolves to false when nothing was submitted. */
	paste(runId: string, text: string): Promise<boolean> | void;
	start(input: {
		projectPath: string;
		agentId: string;
		accountId?: string;
		title?: string;
		resumeSessionId?: string;
	}): Promise<string | null>;
}

export interface TaskPort {
	list(projectPath?: string): Promise<Task[]>;
	get(id: string): Promise<Task | null>;
	create(input: TaskInput): Promise<Task>;
	update(id: string, input: TaskInput): Promise<boolean>;
	setStatus(id: string, status: TaskStatus): Promise<boolean>;
	buildPrompt(taskId: string): Promise<{ prompt: string; presetId: string | null } | null>;
	recordRun(input: TaskAgentRunInput): Promise<TaskAgentRun>;
	runs(taskId: string): Promise<TaskAgentRun[]>;
}
