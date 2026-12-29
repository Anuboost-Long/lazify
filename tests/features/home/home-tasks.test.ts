// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProjectsPanel } from "@/features/home/components/ProjectsPanel";
import { TasksPanel } from "@/features/home/components/TasksPanel";
import { HomePage } from "@/features/home/pages/HomePage";
import type { TaskDetailModal } from "@/features/tasks/components/TaskDetailModal";
import type { Task, TaskInput } from "@/shared/lib/tasks/types";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { dismissFailure, failureNotice } from "@/shared/ui/toast/failure-toast";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: "en", language: "en" },
	}),
}));

type EditorProps = Parameters<typeof TaskDetailModal>[0];
let editor: EditorProps;

// What Home hands the editor, and does with its answers, is what is under test here.
vi.mock("@/features/tasks/components/TaskDetailModal", () => ({
	TaskDetailModal: (props: EditorProps) => {
		editor = props;
		return null;
	},
}));

const task = (overrides: Partial<Task> = {}): Task => ({
	id: "1",
	projectPath: "/p/app",
	name: "Old name",
	description: "",
	requirements: [],
	notes: "",
	presetId: null,
	status: "todo",
	priority: "normal",
	deadline: null,
	sortOrder: 0,
	createdAt: "2026-09-01T00:00:00.000Z",
	updatedAt: "2026-09-01T00:00:00.000Z",
	completedAt: null,
	...overrides,
});

const input: TaskInput = {
	projectPath: "/p/app",
	name: "New name",
	description: "",
	requirements: [],
	notes: "",
	presetId: null,
	priority: "normal",
	deadline: null,
};

const project = {
	id: "/p/app",
	projectPath: "/p/app",
	projectName: "app",
	stack: "vite-react",
	lastSyncedAt: "2026-09-01T00:00:00.000Z",
} as unknown as SyncedWorkspaceProject;

function withLazify(members: Record<string, unknown>) {
	vi.stubGlobal(
		"lazify",
		new Proxy(members, {
			get: (target, name) =>
				Reflect.get(target, name) ??
				(typeof name === "string" && name.startsWith("on") ? () => () => {} : async () => []),
		}),
	);
}

const renderHome = (props: Partial<Parameters<typeof HomePage>[0]> = {}) =>
	render(
		createElement(
			MemoryRouter,
			null,
			createElement(HomePage, {
				projects: [project],
				activeProjectPath: "/p/app",
				onActiveProjectChange: vi.fn(),
				...props,
			}),
		),
	);

const openTask = async () => {
	await userEvent.click(screen.getByRole("button", { name: /home.tasks_window/ }));
	await userEvent.click(await screen.findByRole("button", { name: /^Old name/ }));
};

const newTask = () => userEvent.click(screen.getByRole("button", { name: /tasks.add_task/ }));

beforeEach(() => {
	localStorage.clear();
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
});

afterEach(() => {
	cleanup();
	dismissFailure();
	vi.unstubAllGlobals();
});

describe("a task change that fails", () => {
	it.each([
		["rejects", () => Promise.reject({ code: "io", message: "disk full" })],
		["finds no such task", () => Promise.resolve(false)],
	])("says so when the save %s", async (_name, answer) => {
		withLazify({ listAllTasks: async () => [task()], updateTask: answer });
		renderHome();
		await openTask();

		act(() => void editor.onSaveTask(input));
		await waitFor(() => expect(failureNotice()).not.toBeNull());
	});

	it("says so when a new task cannot be created", async () => {
		withLazify({ createTask: () => Promise.reject({ code: "io", message: "disk full" }) });
		renderHome();
		await newTask();

		act(() => void editor.onSaveTask(input));
		await waitFor(() => expect(failureNotice()).not.toBeNull());
		expect(editor.open).toBe(true);
	});

	it("tells the editor nothing was saved, so it doesn't say Saved", async () => {
		const refuse = async () => {
			throw new Error("disk full");
		};
		withLazify({ createTask: refuse, updateTask: refuse, listAllTasks: async () => [task()] });
		renderHome();

		await newTask();
		await act(async () => expect(await editor.onSaveTask(input)).toBe(false));

		await openTask();
		await act(async () => expect(await editor.onSaveTask(input)).toBe(false));
	});

	it("puts the status back in the editor and says so", async () => {
		withLazify({ listAllTasks: async () => [task()], setTaskStatus: () => Promise.reject(new Error("locked")) });
		renderHome();
		await openTask();

		act(() => editor.onSetStatus("done"));
		await waitFor(() => expect(failureNotice()).not.toBeNull());
		expect(editor.task?.status).toBe("todo");
	});

	it("says so when the list's status button or delete fails", async () => {
		const fail = () => Promise.reject(new Error("locked"));
		withLazify({ listAllTasks: async () => [task()], setTaskStatus: fail, deleteTask: fail });
		renderHome();
		await userEvent.click(screen.getByRole("button", { name: /home.tasks_window/ }));

		await userEvent.click(await screen.findByRole("button", { name: "tasks.cycle_status" }));
		await waitFor(() => expect(failureNotice()).not.toBeNull());
		act(() => dismissFailure());

		await userEvent.click(screen.getByRole("button", { name: "tasks.delete_task" }));
		await userEvent.click(screen.getByRole("button", { name: "global_term.delete" }));
		await waitFor(() => expect(failureNotice()).not.toBeNull());
	});
});

describe("the task editor", () => {
	it("keeps saved text when the status changes afterwards", async () => {
		withLazify({ listAllTasks: async () => [task()], updateTask: async () => true, setTaskStatus: async () => true });
		renderHome();
		await openTask();

		act(() => void editor.onSaveTask(input));
		await act(async () => editor.onSetStatus("doing"));

		expect(editor.task).toMatchObject({ name: "New name", status: "doing" });
	});

	it("creates one task from two quick saves", async () => {
		const createTask = vi.fn(async () => task());
		withLazify({ createTask });
		renderHome();
		await newTask();

		await act(async () => {
			editor.onSaveTask(input);
			editor.onSaveTask(input);
		});
		expect(createTask).toHaveBeenCalledTimes(1);
		expect(editor.task?.id).toBe("1");
	});

	it("stays closed when a new task is created after it was closed", async () => {
		let created: (task: Task) => void = () => {};
		withLazify({ createTask: () => new Promise<Task>((resolve) => (created = resolve)) });
		renderHome();
		await newTask();

		act(() => void editor.onSaveTask(input));
		act(() => editor.onClose());
		await act(async () => created(task()));

		expect(editor.open).toBe(false);
	});

	it("asks which project when the active one was removed", async () => {
		withLazify({});
		renderHome({ activeProjectPath: "/p/removed" });
		await newTask();

		expect(editor.open).toBe(false);
		expect(screen.getByText("prompt_builder.choose_project")).toBeTruthy();
	});
});

describe("the git widget", () => {
	it("leaves out a project that was removed", async () => {
		const getProjectGitStatus = vi.fn();
		withLazify({ getProjectGitStatus });
		renderHome({ activeProjectPath: "/p/removed" });
		await userEvent.click(screen.getByRole("button", { name: /home.customize/ }));
		await userEvent.click(screen.getByRole("button", { name: "home.customize_widgets" }));
		await userEvent.click(screen.getByRole("button", { name: "home.widget_git" }));

		expect(screen.getByText("home.git_no_project")).toBeTruthy();
		expect(getProjectGitStatus).not.toHaveBeenCalled();
	});
});

describe("the task list", () => {
	it("keeps the newest list when an older one arrives late", async () => {
		const answers: ((tasks: Task[]) => void)[] = [];
		withLazify({ listAllTasks: () => new Promise((resolve) => answers.push(resolve)) });
		renderHome();
		await userEvent.click(screen.getByRole("button", { name: /home.tasks_window/ }));
		globalThis.dispatchEvent(new Event("focus"));

		await act(async () => answers[1]([task({ name: "Newest" })]));
		await act(async () => answers[0]([task({ name: "Older" })]));

		expect(screen.getByRole("button", { name: /^Newest/ })).toBeTruthy();
	});

	it("does not call a task overdue on the day it is due, west of UTC", () => {
		const zone = process.env.TZ;
		process.env.TZ = "America/Los_Angeles";
		vi.useFakeTimers({ now: new Date("2026-12-28T20:00:00Z") });
		expect(new Date().getTimezoneOffset()).toBe(480);

		const show = (deadline: string) => {
			const noop = vi.fn();
			const tasks = [task({ deadline })];
			render(
				createElement(TasksPanel, {
					tasks,
					shown: tasks,
					filter: "open",
					projectNames: {},
					onFilterChange: noop,
					onAddTask: noop,
					onOpenTask: noop,
					onCycleStatus: noop,
					onSendPrompt: noop,
					onOpenAgents: noop,
					onDeleteTask: noop,
				}),
			);
			const row = screen.queryByText(`home.overdue ${deadline}`) !== null;
			const tile = screen.getAllByText("home.overdue")[0].parentElement?.textContent?.startsWith("1");
			cleanup();
			return [row, tile];
		};

		try {
			expect(show("2026-12-28")).toEqual([false, false]);
			expect(show("2026-12-27")).toEqual([true, true]);
		} finally {
			vi.useRealTimers();
			if (zone === undefined) delete process.env.TZ;
			else process.env.TZ = zone;
		}
	});
});

describe("the project list", () => {
	it("draws a saved project with no stack or sync date", () => {
		const bare = { projectPath: "/p/app", projectName: "app", lastSyncedAt: "" } as SyncedWorkspaceProject;
		render(
			createElement(ProjectsPanel, {
				projects: [bare],
				tasks: [],
				activeProjectPath: null,
				onOpenProject: vi.fn(),
				onOpenWorkspace: vi.fn(),
			}),
		);

		expect(screen.getByRole("button", { name: /^app/ }).textContent).not.toContain("NaN");
	});
});
