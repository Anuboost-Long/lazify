import { beforeEach, expect, it, vi } from "vitest";

import { markStage, timingLog } from "@/shared/lib/agents/assistant-timing";

beforeEach(() => {
	vi.spyOn(console, "info").mockImplementation(() => undefined);
});

it("logs one line per request, closed by the reply", () => {
	markStage("speech-end");
	markStage("transcript-ready");
	markStage("tool-call", "app_navigate");
	markStage("reply-shown");
	const line = timingLog().at(-1)!;
	expect(line).toMatch(
		/^speech-end \+0ms → transcript-ready \+\d+ms → tool-call\(app_navigate\) \+\d+ms → reply-shown \+\d+ms → total \d+ms$/,
	);
	expect(console.info).toHaveBeenCalledWith("[assistant-timing]", line);
});

it("starts a new request at each speech end", () => {
	const before = timingLog().length;
	markStage("speech-end");
	markStage("speech-end");
	expect(timingLog().length).toBe(before + 2);
});
