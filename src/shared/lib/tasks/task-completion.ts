export const TASK_DONE_MARKER = "LAZIFY-TASK-DONE";

export interface WatchedTaskRun {
	taskId: string;
	runRecordId: string;
	agentRunId: string;
	code: string;
}

const CODE_IN_PROMPT = new RegExp(`word ${TASK_DONE_MARKER}, then a single space, then the code ([0-9a-f]{16}),`, "g");
const watched = new Map<string, WatchedTaskRun>();

export const newCompletionCode = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("");

export const completionRequest = (code: string) =>
	`\n\nCompletion signal: when this task is finished and you have checked your work, print one line made of the word ${TASK_DONE_MARKER}, then a single space, then the code ${code}, then a single space and one sentence saying what you did. Print it once, only when you are done.`;

/** The last one: the request is added at the end, and a task's text can quote an earlier prompt. */
export const codeInPrompt = (prompt: string) => [...prompt.matchAll(CODE_IN_PROMPT)].at(-1)?.[1];

export const doneLine = (code: string) =>
	new RegExp(`^[ \\t\u23FA\u25CF\u2022]*${TASK_DONE_MARKER}[ \\t]+${code}(?:[ \\t]+([^\\n]*))?$`, "m");

export const watchTaskRun = (run: WatchedTaskRun) => watched.set(run.agentRunId, run);
export const watchedTaskRun = (agentRunId: string) => watched.get(agentRunId);
export const unwatchTaskRun = (agentRunId: string) => watched.delete(agentRunId);
