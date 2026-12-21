// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { readAssistantLog } from "@/features/agents/lib/assistant/log/assistant-log";

const ptyBacklog = vi.fn();
const logOf = async (data: string) => {
	ptyBacklog.mockResolvedValue({ data });
	return readAssistantLog("run-1");
};

beforeEach(() => {
	vi.stubGlobal("lazify", { ptyBacklog });
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

it("reads the backlog of the given run", async () => {
	await logOf("hi\r\n");
	expect(ptyBacklog).toHaveBeenCalledWith("run-1");
});

it("returns the plain text without terminal colour codes", async () => {
	const text = await logOf("\x1b[32mTwo tasks\x1b[0m started\r\nAll done\r\n");
	expect(text).toContain("Two tasks started");
	expect(text).toContain("All done");
	expect(text).not.toContain("\x1b");
});

it("keeps the final screen of an overwritten line", async () => {
	const text = await logOf("loading...\rdone      \r\n");
	expect(text).toContain("done");
	expect(text).not.toContain("loading");
});

it("redacts token-shaped secrets but keeps the rest of the line", async () => {
	const secret = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";
	const text = await logOf(`Pushed with ${secret} just now\r\n`);
	expect(text).not.toContain(secret);
	expect(text).toContain("[redacted]");
	expect(text).toContain("Pushed with");
});

it("redacts a line that names a password", async () => {
	const text = await logOf("password hunter2\r\nplain line\r\n");
	expect(text).not.toContain("hunter2");
	expect(text).toContain("plain line");
});

it("is empty when nothing was said", async () => {
	expect((await logOf("")).trim()).toBe("");
});
