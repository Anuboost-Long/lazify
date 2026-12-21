import { expect, it } from "vitest";

import { emptySlice } from "@/shared/lib/agents/usage/cache";
import { claudeAccount, modelFamily } from "@/shared/lib/agents/usage/claude-messages";
import { summarize } from "@/shared/lib/agents/usage/summarize";
import { parseClaudeLine } from "@/shared/lib/agents/usage/transcripts";

const turn = (id: string, model: string | undefined, tokens: number) =>
	JSON.stringify({
		type: "assistant",
		timestamp: new Date().toISOString(),
		message: { id, model, usage: { input_tokens: tokens } },
	});

it("names a model by its family", () => {
	expect(modelFamily("claude-fable-5-2")).toBe("Fable");
	expect(modelFamily("claude-opus-5-5")).toBe("Opus");
	expect(modelFamily("<synthetic>")).toBeNull();
});

it("splits tokens by model and keeps turns without one in the total only", () => {
	const slice = emptySlice();
	for (const line of [
		turn("a", "claude-fable-5-2", 100),
		turn("b", "claude-fable-5-2", 20),
		turn("c", "claude-opus-5-5", 7),
		turn("d", undefined, 3),
	]) {
		parseClaudeLine(line, slice);
	}
	const { slices, daily, modelDaily } = claudeAccount({ "/t.jsonl": slice }, new Set(["/t.jsonl"]), {});

	const { allTime, models } = summarize({
		agentId: "claude",
		label: "Claude",
		slices,
		storedDaily: daily,
		modelDaily,
		sessionTotals: null,
		weeklyBudget: null,
		blockBudget: null,
	});

	expect(allTime.total).toBe(130);
	expect(models?.map(({ name, today, week, allTime }) => [name, today.total, week.total, allTime.total])).toEqual([
		["Fable", 120, 120, 120],
		["Opus", 7, 7, 7],
	]);
});

it("shows a model's own weekly limit beside the account's", () => {
	const resets_at = new Date(Date.now() + 86_400_000).toISOString();
	const { rateLimit } = summarize({
		agentId: "claude",
		label: "Claude",
		slices: [],
		sessionTotals: null,
		weeklyBudget: null,
		blockBudget: null,
		reported: {
			observedAt: new Date().toISOString(),
			fiveHour: null,
			sevenDay: { utilization: 44, resets_at },
			scopedWeekly: [{ scope: "Fable", utilization: 61.5, resets_at }],
			live: true,
		},
	});

	expect(rateLimit?.windows.map(({ scope, usedPercent }) => [scope, usedPercent])).toEqual([
		[undefined, 44],
		["Fable", 61.5],
	]);
	expect(rateLimit?.usedPercent).toBe(61.5);
});
