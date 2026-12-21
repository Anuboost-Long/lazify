import { expect, it, vi } from "vitest";

import { getAgentUsage } from "@/shared/lib/agents/agent-usage";
import { usageKey } from "@/shared/lib/agents/usage/key";

const files = new Map<string, string>();
const transcripts = new Map<string, string>();

vi.mock("@/platform/exec", () => ({ environmentVariable: async () => "/home" }));
vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/data",
	readTextFile: async (path: string) => files.get(path),
	writeTextFile: async (path: string, text: string) => void files.set(path, text),
	listFolder: async (path: string) =>
		transcripts.has(path) ? [{ kind: "file", name: "session.jsonl", path: path + "/session.jsonl" }] : [],
	fileStat: async (path: string) => ({
		size: transcripts.get(path.slice(0, -"/session.jsonl".length))?.length,
		modifiedMs: 1, // Stable while the synthetic file is unchanged.
	}),
	readFileSlice: async (path: string, offset: number) =>
		new TextEncoder().encode(transcripts.get(path.slice(0, -"/session.jsonl".length))?.slice(offset)),
}));
vi.mock("@/shared/lib/agents/custom-agents-store", () => ({ listCustomAgents: async () => [] }));
vi.mock("@/shared/lib/agents/claude-usage-api", () => ({
	getClaudeUtilization: async (accountId = "default") =>
		accountId === "default" ? { sevenDay: { utilization: 12 } } : null,
}));
vi.mock("@/shared/lib/agents/codex-usage-api", () => ({
	getCodexRateLimit: async () => ({ source: "reported" }),
}));

it("keeps sessions, history, limits and budgets separate even after local cleanup", async () => {
	const timestamp = new Date().toISOString();
	const date = timestamp.slice(0, 10);
	files.set(
		"/data/agent-accounts.json",
		JSON.stringify({ accounts: [{ id: "work", label: "Work" }], activeId: "work" }),
	);
	files.set("/data/agent-token-budgets.json", JSON.stringify({ codex: 100, "codex:work": 200 }));
	files.set("/data/agent-usage-days.json", JSON.stringify({ agents: { claude: { [date]: { total: 999 } } } }));
	const work = "/data/agent-accounts/work";
	for (const [root, tokens] of [
		["/home/.", 10],
		[work + "/", 20],
	] as const) {
		transcripts.set(
			root + "claude/projects",
			JSON.stringify({
				timestamp,
				type: "assistant",
				message: { usage: { input_tokens: tokens } },
			}),
		);
		transcripts.set(
			root + "codex/sessions",
			JSON.stringify({
				timestamp,
				payload: { type: "token_count", info: { last_token_usage: { total_tokens: tokens + 1 } } },
			}),
		);
	}
	files.set(
		work + "/claude/stats-cache.json",
		JSON.stringify({
			dailyModelTokens: [{ date, tokensByModel: { opus: 25 } }],
		}),
	);

	const { agents } = await getAgentUsage(timestamp);
	expect(agents.map(usageKey)).toEqual(["claude", "claude:work", "codex", "codex:work"]);
	expect(agents.map((a) => a.session.total)).toEqual([10, 20, 11, 21]);
	expect(agents.map((a) => a.today.total)).toEqual([10, 20, 11, 21]);
	expect(agents.map((a) => a.weeklyBudget)).toEqual([null, null, 100, 200]);
	expect(agents.map((a) => a.rateLimit?.source)).toEqual(["reported", undefined, "reported", "budget"]);
	expect(agents[1].label).toBe("Claude · Work");

	transcripts.clear();
	files.delete(work + "/claude/stats-cache.json");
	const refreshed = await getAgentUsage(timestamp, ["claude"]);
	expect(refreshed.agents.map((a) => a.session.total)).toEqual([0, 0]);
	expect(refreshed.agents.map((a) => a.allTime.total)).toEqual([10, 20]);
	expect(refreshed.agents.map((a) => a.history)).toEqual([[{ date, total: 10 }], [{ date, total: 20 }]]);
});

it("expires cached Codex windows independently on refresh without borrowing Default limits", async () => {
	vi.useFakeTimers();
	try {
		const start = Date.parse("2026-12-16T11:00:00Z");
		vi.setSystemTime(start);
		files.clear();
		transcripts.clear();
		files.set(
			"/data/agent-accounts.json",
			JSON.stringify({
				accounts: [
					{ id: "one", label: "One" },
					{ id: "two", label: "Two" },
				],
			}),
		);
		for (const [id, used] of [
			["one", 60],
			["two", 80],
		] as const) {
			transcripts.set(
				`/data/agent-accounts/${id}/codex/sessions`,
				JSON.stringify({
					timestamp: new Date(start).toISOString(),
					payload: {
						type: "token_count",
						rate_limits: {
							primary: { used_percent: used, window_minutes: 300, resets_at: start / 1000 + 60 },
							secondary: { used_percent: used / 2, window_minutes: 10080, resets_at: start / 1000 + 120 },
						},
					},
				}),
			);
		}
		const refresh = async () => (await getAgentUsage(undefined, ["codex"])).agents;
		const first = await refresh();
		expect(first.map(usageKey)).toEqual(["codex", "codex:one", "codex:two"]);
		expect(first.slice(1).map((a) => a.rateLimit?.usedPercent)).toEqual([60, 80]);
		vi.setSystemTime(start + 60_000);
		const second = await refresh();
		expect(second.slice(1).map((a) => a.rateLimit?.usedPercent)).toEqual([30, 40]);
		expect(second[1].rateLimit?.windows.map((w) => w.kind)).toEqual(["weekly"]);
		expect(second[1].rateLimit?.observedAt).toBe(new Date(start).toISOString());
		vi.setSystemTime(start + 120_000);
		expect((await refresh()).slice(1).map((a) => a.rateLimit)).toEqual([null, null]);
	} finally {
		vi.useRealTimers();
	}
});
