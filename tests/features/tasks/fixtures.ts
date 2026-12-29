import { fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";

import { DEFAULT_PRESET_ID } from "@/features/prompts/lib/builtin-presets";
import type { PromptPreset } from "@/features/prompts/lib/types";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import type { Task, TaskAgentRun, TaskAgentRunInput, TaskInput, TaskStatus } from "@/shared/lib/tasks/types";
import { resetTerminalPaste } from "@/shared/lib/terminal-paste";
import type { PtySession, SyncedWorkspaceProject } from "@/shared/types/lazify";
import { dismissFailure } from "@/shared/ui/toast/failure-toast";

export const label = (key: string, values?: Record<string, unknown>) => i18n.t(key, values) as string;
export const chainError = (message: string) => ({ code: "IO", message });

export function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (reason: unknown) => void;
	const promise = new Promise<T>((yes, no) => {
		resolve = yes;
		reject = no;
	});
	return { promise, resolve, reject };
}

export const makeTask = (id: string, overrides: Partial<Task> = {}): Task => ({
	id,
	projectPath: "/a",
	name: `Task ${id}`,
	description: `About ${id}`,
	requirements: [],
	notes: "",
	presetId: null,
	status: "todo",
	priority: "normal",
	deadline: null,
	sortOrder: 0,
	createdAt: "2026-01-01T00:00:00.000Z",
	updatedAt: "2026-01-01T00:00:00.000Z",
	completedAt: null,
	...overrides,
});

export const session = (runId: string, overrides: Partial<PtySession> = {}) =>
	({
		runId,
		scriptName: `Agent ${runId}`,
		projectPath: "/a",
		projectName: "a",
		pid: 1,
		startedAt: "2026-01-01T00:00:00.000Z",
		isAgent: true,
		...overrides,
	}) as PtySession;

export const projects = [
	{ projectPath: "/a", projectName: "a" },
	{ projectPath: "/b", projectName: "b" },
] as SyncedWorkspaceProject[];

export const presets: PromptPreset[] = [
	{
		id: DEFAULT_PRESET_ID,
		name: "Default",
		description: "",
		template: "{{task_name}}: {{task_description}}",
		isBuiltin: true,
		sortOrder: 0,
	},
];

export const store = { tasks: [] as Task[], runs: [] as TaskAgentRun[], sessions: [] as PtySession[] };

export const lazify = {
	listTasks: vi.fn(),
	createTask: vi.fn(),
	updateTask: vi.fn(),
	setTaskStatus: vi.fn(),
	deleteTask: vi.fn(),
	listTaskRuns: vi.fn(),
	recordTaskRun: vi.fn(),
	buildTaskPrompt: vi.fn(),
	listSessions: vi.fn(),
	listPromptPresets: vi.fn(),
	listContextEntries: vi.fn(),
};

export const writeText = vi.fn();

/** A small in-memory task store behind the bridge, answering as Chain's does. */
export function installTasks() {
	store.tasks = [];
	store.runs = [];
	store.sessions = [session("one")];

	const change = (id: string, values: Partial<Task>) => {
		const found = store.tasks.some((task) => task.id === id);
		store.tasks = store.tasks.map((task) => (task.id === id ? { ...task, ...values } : task));
		return found;
	};

	lazify.listTasks
		.mockReset()
		.mockImplementation(async (projectPath: string) => store.tasks.filter((task) => task.projectPath === projectPath));
	lazify.createTask.mockReset().mockImplementation(async (input: TaskInput) => {
		const created = makeTask(`new-${store.tasks.length}`, input);
		store.tasks = [...store.tasks, created];
		return created;
	});
	lazify.updateTask
		.mockReset()
		.mockImplementation(async (id: string, { projectPath: _path, ...values }: TaskInput) => change(id, values));
	lazify.setTaskStatus.mockReset().mockImplementation(async (id: string, status: TaskStatus) => change(id, { status }));
	lazify.deleteTask.mockReset().mockImplementation(async (id: string) => {
		store.tasks = store.tasks.filter((task) => task.id !== id);
		return true;
	});
	lazify.listTaskRuns.mockReset().mockImplementation(async () => store.runs);
	lazify.recordTaskRun.mockReset().mockImplementation(async (input: TaskAgentRunInput) => {
		change(input.taskId, { status: "doing" });
		return { id: "run", ...input, startedAt: "", completedAt: null, status: "sent" };
	});
	lazify.buildTaskPrompt.mockReset().mockResolvedValue({ prompt: "Do it", presetId: null, usedEntryIds: [] });
	lazify.listSessions.mockReset().mockImplementation(async () => store.sessions);
	lazify.listPromptPresets.mockReset().mockResolvedValue(presets);
	lazify.listContextEntries.mockReset().mockResolvedValue([]);
	writeText.mockReset().mockResolvedValue(undefined);

	Object.defineProperty(globalThis, "lazify", { configurable: true, value: lazify });
	Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
	resetTerminalPaste();
	dismissFailure();
}

export const button = (key: string) => screen.getByRole<HTMLButtonElement>("button", { name: label(key) });
export const click = (key: string) => fireEvent.click(button(key));
export const nameBox = () =>
	screen.getByPlaceholderText<HTMLInputElement>(label(translation.PromptBuilder.TaskNamePlaceholder));
export const descriptionBox = () =>
	screen.getByPlaceholderText<HTMLTextAreaElement>(label(translation.PromptBuilder.DescriptionPlaceholder));
export const notesBox = () =>
	screen.getByPlaceholderText<HTMLTextAreaElement>(label(translation.PromptBuilder.NotesPlaceholder));
export const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
/** Lets every answer already on its way arrive. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
