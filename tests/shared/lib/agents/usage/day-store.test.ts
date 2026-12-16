import { beforeEach, expect, it, vi } from "vitest";

import { readLegacyUsage } from "@/shared/lib/agents/usage/day-store";
import { emptyTotals } from "@/shared/lib/agents/usage/totals";

const files = new Map<string, string>();
vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/data",
	readTextFile: async (path: string) => files.get(path) ?? null,
}));
beforeEach(() => files.clear());
const day = (total: number) => ({ ...emptyTotals(), total });

it("keeps the reported 3 Claude and 64 Codex missing days unassigned without proof of ownership", async () => {
	const older = (length: number) =>
		Object.fromEntries(
			Array.from({ length }, (_, i) => [new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10), day(i + 1)]),
		);
	files.set("/data/agent-usage-days.json", JSON.stringify({ agents: { claude: older(3), codex: older(64) } }));
	const archive = await readLegacyUsage();
	for (const provider of ["claude", "codex"]) {
		await archive.account(provider, "default", "/home", "/home/" + provider, {});
		await archive.account(provider, "work", "/work", "/work/" + provider, {});
	}
	expect(archive.finish().map((g) => [g.agentId, g.accountId, g.days.length])).toEqual([
		["claude", null, 3],
		["codex", null, 64],
	]);
});

it("keeps scoped history separate and never stacks reports, cached days and bare aggregates", async () => {
	const date = "2026-10-08";
	const missing = "2026-10-07";
	files.set(
		"/data/agent-usage-days.json",
		JSON.stringify({
			agents: {
				claude: { [date]: day(900), [missing]: day(800) },
				"claude:work": { [date]: day(600), [missing]: day(400) },
			},
		}),
	);
	files.set(
		"/work/stats-cache.json",
		JSON.stringify({
			dailyModelTokens: [
				{ date, tokensByModel: { opus: 5000 } },
				{ date: missing, tokensByModel: { opus: 5000 } },
				{ date: "2026-10-06", tokensByModel: { opus: 60, sonnet: 40 } },
			],
		}),
	);
	const archive = await readLegacyUsage();
	await archive.account("claude", "default", "/default", "/default/projects", {});
	await archive.account("claude", "work", "/work", "/work/projects", { [date]: day(5) });
	expect(archive.finish()).toEqual([
		{
			agentId: "claude",
			accountId: "work",
			days: [
				{ date, total: 600, overlap: true },
				{ date: missing, total: 400 },
				{ date: "2026-10-06", total: 100 },
			],
		},
		{
			agentId: "claude",
			accountId: null,
			days: [
				{ date, total: 900, overlap: true },
				{ date: missing, total: 800, overlap: true },
			],
		},
	]);
});

it("retains unknown overlapping days even when only a named profile has corrected data", async () => {
	files.set("/data/agent-usage-days.json", JSON.stringify({ agents: { codex: { "2026-10-08": day(1000) } } }));
	const archive = await readLegacyUsage();
	await archive.account("codex", "default", "/default", "/default/sessions", {});
	await archive.account("codex", "work", "/work", "/work/sessions", { "2026-10-08": day(2) });
	expect(archive.finish()).toEqual([
		{ agentId: "codex", accountId: null, days: [{ date: "2026-10-08", total: 1000, overlap: true }] },
	]);
});
