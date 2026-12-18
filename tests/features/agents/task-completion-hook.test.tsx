// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const report = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/platform/tasks", () => ({ reportTaskDone: report }));

import { useTaskCompletion } from "@/features/agents/hooks/use-task-completion";
import {
	completionRequest,
	TASK_DONE_MARKER,
	unwatchTaskRun,
	watchTaskRun,
	watchedTaskRun,
} from "@/shared/lib/tasks/task-completion";

const CODE = "0123456789abcdef";
let emit: (event: { runId: string; data: string }) => void;

beforeEach(() => {
	vi.stubGlobal("lazify", {
		onPtyData: (callback: typeof emit) => {
			emit = callback;
			return () => {};
		},
	});
	watchTaskRun({ taskId: "t1", runRecordId: "r1", agentRunId: "run-1", code: CODE });
});

afterEach(() => {
	unwatchTaskRun("run-1");
	vi.unstubAllGlobals();
	report.mockClear();
});

it("moves the task on only when the session prints its own code", () => {
	renderHook(() => useTaskCompletion());
	emit({ runId: "run-1", data: `${completionRequest(CODE)}\r\n` });
	emit({ runId: "run-1", data: `${TASK_DONE_MARKER} ffffffffffffffff nope\r\n` });
	expect(report).not.toHaveBeenCalled();
	emit({ runId: "run-1", data: `${TASK_DONE_MARKER} ${CODE} Fixed the badge.\r\n` });
	expect(report).toHaveBeenCalledTimes(1);
	expect((report.mock.calls as unknown as unknown[][])[0][1]).toBe("Fixed the badge.");
	expect(watchedTaskRun("run-1")).toBeUndefined();
});

it("ignores sessions that were not sent a task", () => {
	renderHook(() => useTaskCompletion());
	emit({ runId: "other", data: `${TASK_DONE_MARKER} ${CODE} done\r\n` });
	expect(report).not.toHaveBeenCalled();
});
