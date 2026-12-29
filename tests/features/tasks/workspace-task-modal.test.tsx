// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { WorkspaceTaskModal } from "@/features/tasks";
import { translation } from "@/i18n/translation";
import type { Task } from "@/shared/lib/tasks/types";

import {
	chainError,
	click,
	deferred,
	installTasks,
	lazify,
	makeTask,
	nameBox,
	projects,
	settle,
	type,
} from "./fixtures";

const onClose = vi.fn();
beforeEach(() => {
	installTasks();
	onClose.mockReset();
});
afterEach(cleanup);

const modal = (open = true) => (
	<WorkspaceTaskModal open={open} projectPath="/a" projects={projects} onClose={onClose} />
);

async function saveNew() {
	type(nameBox(), "New");
	click(translation.GlobalTerm.Save);
	await act(settle);
}

it("opens blank again after being closed during the first save", async () => {
	const made = deferred<Task>();
	lazify.createTask.mockReturnValueOnce(made.promise);
	const view = render(modal());
	await saveNew();
	click(translation.GlobalTerm.Close);
	view.rerender(modal(false));
	await act(async () => made.resolve(makeTask("new", { name: "New" })));
	await act(settle);
	view.rerender(modal());
	expect(nameBox().value).toBe("");
});

it("keeps what was typed and says why when saving fails", async () => {
	lazify.createTask.mockRejectedValueOnce(chainError("disk is full"));
	render(modal());
	await saveNew();
	expect(screen.getByText("disk is full")).toBeTruthy();
	expect(nameBox().value).toBe("New");
});

it("asks before deleting", async () => {
	render(modal());
	await saveNew();
	click(translation.Tasks.DeleteTask);
	await act(settle);
	expect(lazify.deleteTask).not.toHaveBeenCalled();
	click(translation.GlobalTerm.Delete);
	await act(settle);
	expect(lazify.deleteTask).toHaveBeenCalledTimes(1);
	expect(onClose).toHaveBeenCalledTimes(1);
});
