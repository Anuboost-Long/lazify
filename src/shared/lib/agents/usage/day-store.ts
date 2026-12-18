import { appDataPath, readTextFile } from "@/platform/folders";
import type { LegacyUsageHistory, TokenTotals } from "@/shared/types/agents";

import type { FileSlice } from "./cache";

type Days = Record<string, TokenTotals>;

async function readJson<T>(path: string): Promise<T | null> {
	try {
		return JSON.parse((await readTextFile(path)) ?? "") as T;
	} catch {
		return null;
	}
}

export function isTranscriptPath(root: string, path: string): boolean {
	const prefix = root + "/";
	if (!path.startsWith(prefix) || !path.endsWith(".jsonl")) return false;
	return path
		.slice(prefix.length)
		.split("/")
		.every((part) => part && part !== "." && part !== ".." && !part.includes("\\"));
}

function valid(date: string, total: number) {
	return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isSafeInteger(total) && total > 0;
}

function entries(days: Days | undefined) {
	return Object.entries(days ?? {}).filter(([date, day]) => valid(date, day?.total));
}

/** Read-only archive. All numbers here use old accounting rules. No legacy
 * value is an input to the corrected totals, limits, budgets or charts. */
export async function readLegacyUsage() {
	const data = await appDataPath();
	const [days, cache] = await Promise.all([
		readJson<{ version?: number; agents: Record<string, Days> }>(data + "/agent-usage-days.json"),
		readJson<{ version: number; agents: Record<string, Record<string, FileSlice>> }>(data + "/agent-usage-cache.json"),
	]);
	const stored = days?.version === undefined ? days?.agents : undefined;
	const files = cache?.version === 3 ? cache.agents : undefined;
	const history: LegacyUsageHistory[] = [];
	const covered = new Map<string, Set<string>>();

	function append(agentId: string, accountId: string | null, values: Map<string, number>, overlapping: Set<string>) {
		if (!values.size) return;
		const days = [...values]
			.sort(([a], [b]) => b.localeCompare(a))
			.map(([date, total]) => ({ date, total, ...(overlapping.has(date) ? { overlap: true } : {}) }));
		history.push({ agentId, accountId, days });
	}

	async function account(agentId: string, accountId: string, folder: string, root: string, corrected: Days) {
		const key = agentId + ":" + accountId;
		const values = new Map<string, number>();
		// Prefer the explicitly scoped day. Cache slices and Claude reports
		// only fill missing dates, never stack multiple copies of a day.
		for (const [date, day] of entries(stored?.[key])) values.set(date, day.total);
		const fromFiles = new Map<string, number>();
		for (const [path, slice] of Object.entries({ ...files?.[agentId], ...files?.[key] })) {
			if (!isTranscriptPath(root, path)) continue;
			for (const [date, day] of entries(slice?.daily)) fromFiles.set(date, (fromFiles.get(date) ?? 0) + day.total);
		}
		for (const [date, total] of fromFiles) if (!values.has(date)) values.set(date, total);
		if (agentId === "claude") {
			const stats = await readJson<{ dailyModelTokens?: { date: string; tokensByModel: Record<string, number> }[] }>(
				folder + "/stats-cache.json",
			);
			if (Array.isArray(stats?.dailyModelTokens)) {
				for (const item of stats.dailyModelTokens) {
					if (!item?.tokensByModel) continue;
					const total = Object.values(item.tokensByModel).reduce((a, b) => a + b, 0);
					if (valid(item.date, total) && !values.has(item.date)) values.set(item.date, total);
				}
			}
		}
		const dates = covered.get(agentId) ?? new Set<string>();
		covered.set(agentId, dates);
		// Even a single corrected event used to hide a whole legacy day.
		// Keep the original observation. Neither basis measures the missing part.
		const correctedDates = new Set(Object.keys(corrected));
		for (const date of correctedDates) dates.add(date);
		for (const date of values.keys()) dates.add(date);
		append(agentId, accountId, values, correctedDates);
	}

	function finish() {
		// No creation timestamp or reliable pre-profile cutoff exists.
		// A bare provider day could span several accounts. Never assign it.
		for (const [agentId, dates] of covered) {
			const unknown = new Map<string, number>();
			for (const [date, day] of entries(stored?.[agentId])) unknown.set(date, day.total);
			append(agentId, null, unknown, dates);
		}
		return history;
	}
	return { account, finish };
}
