import { expect, it } from "vitest";

import { summarize } from "@/shared/lib/agents/usage/summarize";

it("still reports usage when the account sends a reset time that isn't a date", () => {
	const summary = summarize({
		agentId: "claude",
		label: "Claude",
		slices: [],
		sessionTotals: null,
		weeklyBudget: null,
		blockBudget: null,
		reported: {
			observedAt: new Date().toISOString(),
			fiveHour: { utilization: 40, resets_at: "soon" },
			sevenDay: null,
			live: true,
		},
	});

	expect(summary.sessionWindow).toMatchObject({ source: "reported", usedPercent: 40 });
});
