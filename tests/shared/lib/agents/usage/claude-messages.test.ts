import { expect, it, vi } from "vitest";

import type { FileSlice } from "@/shared/lib/agents/usage/cache";
import { parseClaudeLine } from "@/shared/lib/agents/usage/transcripts";

vi.mock("@chain/sdk", () => ({ desktop: {} }));

const fresh = (): FileSlice => ({
	size: 0,
	mtimeMs: 0,
	offset: 0,
	daily: {},
	hourly: {},
	hourlyFirst: {},
	lastActivity: null,
	rateLimit: null,
});
const line = (id: string | undefined, output: number, timestamp = "2026-12-10T12:00:00.000Z") =>
	JSON.stringify({
		type: "assistant",
		timestamp,
		message: {
			id,
			usage: {
				input_tokens: 10,
				output_tokens: output,
				cache_read_input_tokens: 30,
				cache_creation_input_tokens: 5,
			},
		},
	});

it("uses the final usage per ID even when updates interleave, repeat or decrease", () => {
	const slice = fresh();
	for (const event of [line("a", 1), line("b", 3), line("a", 25), line("a", 25), line("a", 7)])
		parseClaudeLine(event, slice);
	expect(slice.daily["2026-12-10"]).toEqual({
		input: 20,
		output: 10,
		cacheRead: 60,
		cacheWrite: 10,
		messages: 2,
		total: 100,
	});
	expect(slice.hourly["2026-12-10T12"]).toEqual(slice.daily["2026-12-10"]);
});

it("moves a finalized message to the final UTC day after restoring parser state", () => {
	const slice = fresh();
	parseClaudeLine(line("a", 1), slice);
	const next = JSON.parse(JSON.stringify(slice)) as FileSlice;
	parseClaudeLine(line("a", 8, "2026-12-11T04:00:00.000Z"), next);
	expect(Object.keys(next.daily)).toEqual(["2026-12-11"]);
	expect(Object.keys(next.hourlyFirst)).toEqual(["2026-12-11T04"]);
	expect(next.daily["2026-12-11"].total).toBe(53);
});

it("keeps independent records when older data has no ID", () => {
	const slice = fresh();
	parseClaudeLine(line(undefined, 2), slice);
	parseClaudeLine(line(undefined, 2), slice);
	expect(slice.daily["2026-12-10"].total).toBe(94);
});
