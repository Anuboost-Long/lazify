// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TaskDetailModal } from "@/features/tasks/components/TaskDetailModal";
import { TaskDetailPane } from "@/features/tasks/components/TaskDetailPane";
import { TaskRunHistory } from "@/features/tasks/components/TaskRunHistory";
import { translation } from "@/i18n/translation";
import type { TaskAgentRun } from "@/shared/lib/tasks/types";
import { registerTerminalPaste } from "@/shared/lib/terminal-paste";
import { failureNotice } from "@/shared/ui/toast/failure-toast";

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
	presets,
	projects,
	settle,
	store,
	type,
	writeText,
} from "./fixtures";

beforeEach(installTasks);
afterEach(cleanup);

type PaneProps = ComponentProps<typeof TaskDetailPane>;

const pane = (props: Partial<PaneProps> = {}) => (
	<StrictMode>
		<TaskDetailPane
			task={makeTask("1")}
			projectPath="/a"
			projectName="a"
			presets={presets}
			onSaveTask={() => {}}
			onSetStatus={() => {}}
			onDeleteTask={() => {}}
			onSent={() => {}}
			{...props}
		/>
	</StrictMode>
);

const run = (overrides: Partial<TaskAgentRun> = {}): TaskAgentRun => ({
	id: "r1",
	taskId: "1",
	agentRunId: "one",
	agentLabel: "Claude",
	presetId: null,
	generatedPrompt: "what was sent",
	startedAt: "2026-01-01T10:00:00.000Z",
	completedAt: null,
	status: "sent",
	...overrides,
});

const sendTo = async (name: string) => {
	click(translation.PromptBuilder.SendToAgent);
	fireEvent.click(await screen.findByText(name));
	await act(settle);
};

describe("unsaved edits", () => {
	it("survive a status change", async () => {
		const view = render(pane());
		await act(settle);
		type(descriptionBox(), "not saved yet");
		view.rerender(pane({ task: makeTask("1", { status: "doing" }) }));
		expect(descriptionBox().value).toBe("not saved yet");
		expect(nameBox().value).toBe("Task 1");
	});

	it("survive the answer to the first save", async () => {
		const view = render(pane({ task: null }));
		await act(settle);
		type(nameBox(), "New");
		click(translation.GlobalTerm.Save);
		type(descriptionBox(), "typed while saving");
		view.rerender(pane({ task: makeTask("9", { name: "New", description: "" }) }));
		await act(settle);
		expect(descriptionBox().value).toBe("typed while saving");
		expect(nameBox().value).toBe("New");
	});

	it("don't follow into another task", async () => {
		const view = render(pane());
		await act(settle);
		type(descriptionBox(), "not saved yet");
		type(screen.getByPlaceholderText(label(translation.PromptBuilder.PreviewEmpty)), "prompt for task 1");
		view.rerender(pane({ task: makeTask("2") }));
		expect(descriptionBox().value).toBe("About 2");
		expect(
			screen.getByPlaceholderText<HTMLTextAreaElement>(label(translation.PromptBuilder.PreviewEmpty)).value,
		).not.toBe("prompt for task 1");
	});
});

describe("saving", () => {
	it("makes one task however often Save is pressed", async () => {
		const answer = deferred<boolean>();
		const onSaveTask = vi.fn(() => answer.promise);
		render(pane({ task: null, onSaveTask: onSaveTask as never }));
		await act(settle);
		type(nameBox(), "New");
		const save = button(translation.GlobalTerm.Save);
		fireEvent.click(save);
		fireEvent.click(save);
		expect(onSaveTask).toHaveBeenCalledTimes(1);
		expect(screen.queryByText(label(translation.GlobalTerm.Saved))).toBeNull();

		await act(async () => answer.resolve(true));
		expect(button(translation.GlobalTerm.Saved)).toBeTruthy();
	});

	it("doesn't say Saved when nothing was saved, and can be tried again", async () => {
		render(pane({ onSaveTask: (async () => false) as never }));
		await act(settle);
		click(translation.Tasks.SaveToTask);
		await act(settle);
		expect(button(translation.Tasks.SaveToTask).disabled).toBe(false);
	});
});

describe("copying", () => {
	it("says when the clipboard refuses the prompt", async () => {
		writeText.mockRejectedValue(new Error("NotAllowedError"));
		render(pane());
		await act(settle);
		click(translation.PromptBuilder.Copy);
		await act(settle);
		expect(failureNotice()).not.toBeNull();
		expect(button(translation.PromptBuilder.Copy)).toBeTruthy();
	});

	it("says when the clipboard refuses an earlier prompt", async () => {
		writeText.mockRejectedValue(new Error("NotAllowedError"));
		store.runs = [run()];
		render(<TaskRunHistory taskId="1" />);
		await screen.findByText("Claude");
		click(translation.Tasks.CopyRunPrompt);
		await act(settle);
		expect(failureNotice()).not.toBeNull();
	});
});

describe("the run history", () => {
	it("doesn't claim nothing was sent when it can't be read", async () => {
		lazify.listTaskRuns.mockRejectedValue(chainError("disk is locked"));
		render(<TaskRunHistory taskId="1" />);
		await act(settle);
		expect(screen.queryByText(label(translation.Tasks.NoRuns))).toBeNull();
	});

	it("doesn't claim nothing was sent before it knows", async () => {
		lazify.listTaskRuns.mockReturnValue(new Promise(() => {}));
		render(<TaskRunHistory taskId="1" />);
		await act(settle);
		expect(screen.queryByText(label(translation.Tasks.NoRuns))).toBeNull();
	});

	it("shows a damaged date as it was stored", async () => {
		store.runs = [run({ startedAt: "yesterday-ish" })];
		render(<TaskRunHistory taskId="1" />);
		expect(await screen.findByText("yesterday-ish")).toBeTruthy();
	});
});

describe("sending", () => {
	it("says so when the prompt went out but wasn't kept", async () => {
		const pasted = vi.fn();
		registerTerminalPaste("one", pasted);
		lazify.recordTaskRun.mockRejectedValue(chainError("disk is full"));
		const onSent = vi.fn();
		render(pane({ onSent }));
		await act(settle);
		await sendTo("Agent one");
		expect(pasted).toHaveBeenCalledTimes(1);
		expect(onSent).toHaveBeenCalledTimes(1);
		expect(failureNotice()).not.toBeNull();
	});

	it("sends once while the first send is still being kept", async () => {
		const pasted = vi.fn();
		registerTerminalPaste("one", pasted);
		lazify.recordTaskRun.mockReturnValue(new Promise(() => {}));
		render(pane());
		await act(settle);
		await sendTo("Agent one");
		const again = button(translation.PromptBuilder.SendToAgent);
		if (!again.disabled) await sendTo("Agent one");
		expect(pasted).toHaveBeenCalledTimes(1);
	});

	it("doesn't record a send to an agent that has ended", async () => {
		const onSent = vi.fn();
		render(pane({ onSent }));
		await act(settle);
		click(translation.PromptBuilder.SendToAgent);
		const agent = await screen.findByText("Agent one");
		store.sessions = [];
		fireEvent.click(agent);
		await act(settle);
		expect(lazify.recordTaskRun).not.toHaveBeenCalled();
		expect(onSent).not.toHaveBeenCalled();
		expect(screen.getByRole("alert")).toBeTruthy();
	});

	it("doesn't say no agent is running when it couldn't ask", async () => {
		lazify.listSessions.mockRejectedValue(chainError("no answer"));
		render(pane());
		await act(settle);
		click(translation.PromptBuilder.SendToAgent);
		await act(settle);
		expect(screen.queryByText(label(translation.PromptBuilder.NoAgentRunning))).toBeNull();
	});

	it("closes only the agent list on Escape, not the task being edited", async () => {
		const onClose = vi.fn();
		render(
			<TaskDetailModal
				open
				task={makeTask("1")}
				projectPath="/a"
				projectName="a"
				projects={projects}
				presets={presets}
				onSaveTask={() => {}}
				onSetStatus={() => {}}
				onDeleteTask={() => {}}
				onSent={() => {}}
				onClose={onClose}
			/>,
		);
		await act(settle);
		click(translation.PromptBuilder.SendToAgent);
		await screen.findByText("Agent one");
		fireEvent.keyDown(document.body, { key: "Escape" });
		await waitFor(() => expect(screen.queryByText("Agent one")).toBeNull());
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.keyDown(document.body, { key: "Escape" });
		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
