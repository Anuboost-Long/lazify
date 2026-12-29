// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SendTaskModal } from "@/features/tasks/components/SendTaskModal";
import { translation } from "@/i18n/translation";
import { registerTerminalPaste } from "@/shared/lib/terminal-paste";
import { failureNotice } from "@/shared/ui/toast/failure-toast";

import { chainError, deferred, installTasks, label, lazify, makeTask, settle, store } from "./fixtures";

const pasted = vi.fn();
const onSent = vi.fn();
const onClose = vi.fn();

beforeEach(() => {
	installTasks();
	for (const mock of [pasted, onSent, onClose]) mock.mockReset();
	registerTerminalPaste("one", pasted);
});
afterEach(cleanup);

const modal = (open = true) => <SendTaskModal open={open} task={makeTask("1")} onSent={onSent} onClose={onClose} />;
const agent = () => screen.findByRole<HTMLButtonElement>("button", { name: /Agent one/ });
const send = async () => {
	fireEvent.click(await agent());
	await act(settle);
};

it("can be tried again after the prompt couldn't be built", async () => {
	lazify.buildTaskPrompt.mockRejectedValueOnce(chainError("disk is locked"));
	render(modal());
	await send();
	expect(screen.getByText("disk is locked")).toBeTruthy();
	expect((await agent()).disabled).toBe(false);

	await send();
	expect(pasted).toHaveBeenCalledTimes(1);
	expect(onSent).toHaveBeenCalledTimes(1);
});

it("says so when the task is gone", async () => {
	lazify.buildTaskPrompt.mockResolvedValue(null);
	render(modal());
	await send();
	expect(screen.getByRole("alert")).toBeTruthy();
	expect(pasted).not.toHaveBeenCalled();
});

it("sends nothing after it was closed", async () => {
	const built = deferred<unknown>();
	lazify.buildTaskPrompt.mockReturnValue(built.promise);
	const view = render(modal());
	await send();
	view.rerender(modal(false));
	await act(async () => built.resolve({ prompt: "Do it", presetId: null, usedEntryIds: [] }));
	await act(settle);
	expect(pasted).not.toHaveBeenCalled();
	expect(lazify.recordTaskRun).not.toHaveBeenCalled();
	expect(onSent).not.toHaveBeenCalled();
});

it("counts as sent when only the history couldn't be written", async () => {
	lazify.recordTaskRun.mockRejectedValue(chainError("disk is full"));
	render(modal());
	await send();
	expect(pasted).toHaveBeenCalledTimes(1);
	expect(onSent).toHaveBeenCalledTimes(1);
	expect(onClose).toHaveBeenCalledTimes(1);
	expect(failureNotice()).not.toBeNull();
});

it("doesn't record a send to an agent that has ended", async () => {
	render(modal());
	await agent();
	store.sessions = [];
	await send();
	expect(lazify.recordTaskRun).not.toHaveBeenCalled();
	expect(onSent).not.toHaveBeenCalled();
	expect(screen.getByRole("alert")).toBeTruthy();
});

it("doesn't say no agent is running before it knows, or when it couldn't ask", async () => {
	const sessions = deferred<never>();
	lazify.listSessions.mockReturnValue(sessions.promise);
	render(modal());
	await act(settle);
	expect(screen.queryByText(label(translation.PromptBuilder.NoAgentRunning))).toBeNull();
	await act(async () => sessions.reject(chainError("no answer")));
	expect(screen.queryByText(label(translation.PromptBuilder.NoAgentRunning))).toBeNull();
});
