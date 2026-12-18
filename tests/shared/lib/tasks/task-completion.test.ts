import { expect, it } from "vitest";

import {
	codeInPrompt,
	completionRequest,
	doneLine,
	newCompletionCode,
	TASK_DONE_MARKER,
} from "@/shared/lib/tasks/task-completion";

it("finds the code a prompt carries", () => {
	const code = newCompletionCode();
	expect(code).toMatch(/^[0-9a-f]{16}$/);
	expect(codeInPrompt(`Do the thing.${completionRequest(code)}`)).toBe(code);
	expect(codeInPrompt("Do the thing.")).toBeUndefined();
});

it("does not mistake the echoed instruction for a report", () => {
	const code = newCompletionCode();
	expect(doneLine(code).test(completionRequest(code))).toBe(false);
});

it("reads the agent's own line, with its summary", () => {
	const code = newCompletionCode();
	const match = doneLine(code).exec(`working\n\u23FA ${TASK_DONE_MARKER} ${code} Added the route and tests.\nmore`);
	expect(match?.[1]).toBe("Added the route and tests.");
});

it("ignores a line with another code", () => {
	expect(doneLine(newCompletionCode()).test(`${TASK_DONE_MARKER} ${newCompletionCode()} done`)).toBe(false);
});
