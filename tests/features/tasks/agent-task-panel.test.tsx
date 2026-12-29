// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AgentTaskPanel } from "@/features/tasks";
import { translation } from "@/i18n/translation";
import type { Task } from "@/shared/lib/tasks/types";

import {
	button,
	chainError,
	click,
	deferred,
	descriptionBox,
	installTasks,
	label,
	lazify,
	makeTask,
	nameBox,
	notesBox,
	projects,
	settle,
	store,
	type,
} from "./fixtures";

beforeEach(installTasks);
afterEach(cleanup);

const panel = (projectPath = "/a") => (
	<MemoryRouter>
		<AgentTaskPanel projectPath={projectPath} projects={projects} onClose={() => {}} />
	</MemoryRouter>
);

const row = async (name: string) => screen.findByRole("button", { name });
const open = async (name: string) => fireEvent.click(await row(name));
const group = (key: string) => screen.queryByText(label(key), { selector: "section *" })?.closest("section");
const confirmDelete = () =>
	fireEvent.click(
		within(screen.getByText(/its prompt history will be deleted/).closest<HTMLElement>(".fixed")!).getByRole("button", {
			name: label(translation.GlobalTerm.Delete),
		}),
	);

describe("the list", () => {
	it("never shows one project's tasks under another", async () => {
		store.tasks = [makeTask("1")];
		const view = render(panel());
		await row("Task 1");

		const answer = deferred<Task[]>();
		lazify.listTasks.mockReturnValueOnce(answer.promise);
		view.rerender(panel("/b"));
		await act(settle);
		expect(screen.queryByText("Task 1")).toBeNull();
		expect(screen.queryByText(label(translation.Tasks.Empty))).toBeNull();

		await act(async () => answer.resolve([makeTask("2", { projectPath: "/b" })]));
		await row("Task 2");
	});

	it("ignores an answer for the project that was left", async () => {
		const late = deferred<Task[]>();
		lazify.listTasks.mockReturnValueOnce(late.promise);
		store.tasks = [makeTask("2", { projectPath: "/b" })];
		const view = render(panel());
		view.rerender(panel("/b"));
		await row("Task 2");

		await act(async () => late.resolve([makeTask("1")]));
		expect(screen.queryByText("Task 1")).toBeNull();
		expect(screen.getByText("Task 2")).toBeTruthy();
	});

	it("says the tasks couldn't be read, not that there are none", async () => {
		lazify.listTasks.mockRejectedValue(chainError("disk is locked"));
		render(panel());
		await screen.findByText("disk is locked");
		expect(screen.queryByText(label(translation.GlobalTerm.Loading))).toBeNull();
		expect(screen.queryByText(label(translation.Tasks.Empty))).toBeNull();
	});

	it("puts a task back when its move fails, and says why", async () => {
		store.tasks = [makeTask("1")];
		render(panel());
		await row("Task 1");
		lazify.setTaskStatus.mockRejectedValueOnce(chainError("disk is full"));
		click(translation.Tasks.CycleStatus);

		await screen.findByText("disk is full");
		await waitFor(() => expect(group(translation.Tasks.StatusTodo)).toBeTruthy());
		expect(group(translation.Tasks.StatusDoing)).toBeFalsy();
	});

	it("writes two quick moves one after the other", async () => {
		store.tasks = [makeTask("1")];
		render(panel());
		await row("Task 1");
		const first = deferred<boolean>();
		lazify.setTaskStatus.mockReturnValueOnce(first.promise);
		click(translation.Tasks.CycleStatus);
		click(translation.Tasks.CycleStatus);
		await act(settle);
		expect(lazify.setTaskStatus).toHaveBeenCalledTimes(1);

		await act(async () => first.resolve(true));
		await act(settle);
		expect(store.tasks[0].status).toBe("done");
		expect(group(translation.Tasks.StatusDone)).toBeTruthy();
	});

	it("still lists a task stored with a status and priority it doesn't know", async () => {
		store.tasks = [makeTask("1", { status: "blocked" as never, priority: "urgent" as never })];
		render(panel());
		await row("Task 1");
		expect(screen.getByText(label(translation.Tasks.PriorityNormal))).toBeTruthy();
		click(translation.Tasks.CycleStatus);
		await act(settle);
		expect(lazify.setTaskStatus).toHaveBeenCalledWith("1", "doing");
	});
});

describe("deleting", () => {
	it("keeps the open task and its edits when the question is cancelled", async () => {
		store.tasks = [makeTask("1")];
		render(panel());
		await open("Task 1");
		type(descriptionBox(), "my edit");
		click(translation.Tasks.DeleteTask);

		const question = screen.getByText(/its prompt history will be deleted/).closest<HTMLElement>(".fixed")!;
		const editor = descriptionBox().closest<HTMLElement>(".fixed")!;
		expect(editor.compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

		fireEvent.click(within(question).getByRole("button", { name: label(translation.GlobalTerm.Cancel) }));
		expect(descriptionBox().value).toBe("my edit");
		expect(lazify.deleteTask).not.toHaveBeenCalled();
	});

	it("closes the open task once it is deleted", async () => {
		store.tasks = [makeTask("1")];
		render(panel());
		await open("Task 1");
		click(translation.Tasks.DeleteTask);
		confirmDelete();
		await act(settle);
		expect(screen.queryByPlaceholderText(label(translation.PromptBuilder.TaskNamePlaceholder))).toBeNull();
		expect(screen.queryByText("Task 1")).toBeNull();
	});

	it("keeps the task and says why when deleting fails", async () => {
		store.tasks = [makeTask("1")];
		render(panel());
		await open("Task 1");
		type(descriptionBox(), "my edit");
		lazify.deleteTask.mockRejectedValueOnce(chainError("disk is locked"));
		click(translation.Tasks.DeleteTask);
		confirmDelete();
		await screen.findByText("disk is locked");
		expect(descriptionBox().value).toBe("my edit");
	});
});

describe("editing", () => {
	it("doesn't let a late first save take over a task opened since", async () => {
		store.tasks = [makeTask("1")];
		render(panel());
		await row("Task 1");
		const made = deferred<Task>();
		lazify.createTask.mockReturnValueOnce(made.promise);
		click(translation.Tasks.AddTask);
		type(nameBox(), "Brand new");
		click(translation.GlobalTerm.Save);
		fireEvent.click(screen.getAllByRole("button", { name: label(translation.GlobalTerm.Close) }).at(-1)!);

		await open("Task 1");
		await act(async () => made.resolve(makeTask("new", { name: "Brand new" })));
		await act(settle);
		expect(nameBox().value).toBe("Task 1");
	});

	it("doesn't bring old text back when the status changes after a save", async () => {
		store.tasks = [makeTask("1")];
		render(panel());
		await open("Task 1");
		type(descriptionBox(), "saved text");
		click(translation.Tasks.SaveToTask);
		await act(settle);
		click(translation.Tasks.StatusDoing);
		await act(settle);
		expect(descriptionBox().value).toBe("saved text");
		expect(store.tasks[0]).toMatchObject({ description: "saved text", status: "doing" });
	});

	it("shows the old status again when the move from the open task fails", async () => {
		store.tasks = [makeTask("1")];
		render(panel());
		await open("Task 1");
		lazify.setTaskStatus.mockRejectedValueOnce(chainError("disk is full"));
		click(translation.Tasks.StatusDone);
		await screen.findByText("disk is full");
		await waitFor(() => expect(button(translation.Tasks.StatusTodo).getAttribute("aria-pressed")).toBe("true"));
	});

	it("keeps what an agent reported while the task was open", async () => {
		store.tasks = [makeTask("1", { notes: "mine" })];
		render(panel());
		await open("Task 1");
		store.tasks = [{ ...store.tasks[0], notes: "mine\n\nAgent report: done", status: "done" }];
		type(descriptionBox(), "clearer");
		click(translation.Tasks.SaveToTask);
		await act(settle);
		expect(store.tasks[0]).toMatchObject({ description: "clearer", notes: "mine\n\nAgent report: done" });
		expect(notesBox().value).toBe("mine\n\nAgent report: done");
	});

	it("doesn't say Saved for a task that is gone", async () => {
		store.tasks = [makeTask("1")];
		render(panel());
		await open("Task 1");
		store.tasks = [];
		type(descriptionBox(), "clearer");
		click(translation.Tasks.SaveToTask);
		await screen.findByRole("alert");
		expect(screen.queryByText(label(translation.GlobalTerm.Saved))).toBeNull();
		expect(descriptionBox().value).toBe("clearer");
	});
});

it("shows a task as in progress once its prompt has been sent from the open task", async () => {
	store.tasks = [makeTask("1")];
	render(panel());
	await open("Task 1");
	const recorded = deferred<void>();
	const record = lazify.recordTaskRun.getMockImplementation()!;
	lazify.recordTaskRun.mockImplementationOnce(async (input) => {
		await recorded.promise;
		return record(input);
	});
	click(translation.PromptBuilder.SendToAgent);
	fireEvent.click(await screen.findByText("Agent one"));
	await act(settle);
	await act(async () => recorded.resolve());
	await act(settle);
	expect(group(translation.Tasks.StatusDoing)).toBeTruthy();
});
