import type { TokenTotals } from "@/shared/types/agents";

import { emptySlice, type CodexEvent, type FileSlice } from "./cache";
import { addTotals, emptyTotals, record } from "./totals";

// Keep known missing days. A replacement may revise a surviving day downwards.
// Without a turn ID we cannot safely add the old reading to the replacement.
export function reconcileCodex(previous: FileSlice, next: FileSlice, append: boolean) {
	const prior = [...(previous.retiredEvents ?? []), ...(previous.codexEvents ?? [])];
	const retained = prior.filter((event) => !next.daily[event.timestamp.slice(0, 10)]);
	if (retained.length) next.retiredEvents = retained;
	else delete next.retiredEvents;
	if (!append) {
		for (const [day, totals] of Object.entries(previous.daily)) {
			if (next.daily[day] && next.daily[day].total !== totals.total) (next.unresolved ??= {})[day] = totals;
		}
	}
	const oldDays = { ...previous.removedCodexDays, ...(previous.codexParserVersion === 1 ? previous.daily : {}) };
	for (const [day, totals] of Object.entries(oldDays)) {
		if (!next.daily[day] && !next.baselineDays?.[day]) continue;
		(next.unresolved ??= {})[day] = totals;
		delete oldDays[day];
	}
	if (Object.keys(oldDays).length) next.removedCodexDays = oldDays;
	else delete next.removedCodexDays;
	if (
		!previous.codexParserVersion ||
		previous.codexParserVersion === 1 ||
		(previous.rollout && next.rollout && previous.rollout !== next.rollout)
	)
		next.uncertain = true;
}

function signature(event: CodexEvent) {
	const { timestamp, balance, totals } = event;
	return JSON.stringify([timestamp, balance, totals.total, totals.input, totals.output, totals.cacheRead]);
}

export function codexAccount(files: Record<string, FileSlice>, live: Set<string>, since?: string) {
	const daily: Record<string, TokenTotals> = {};
	const current = emptySlice();
	const session = since ? emptyTotals() : null;
	const cutoff = since ? Date.parse(since) : 0;
	let uncertain = false;
	// Match copies by rollout and observation, never by balance alone. Retain
	// multiplicity inside a file. A missing rollout ID makes a match tentative.
	const observations = new Map<string, Map<string, { event: CodexEvent; active: boolean }>>();
	for (const [path, slice] of Object.entries(files)) {
		const active = live.has(path);
		if (active) {
			if (slice.lastActivity && (!current.lastActivity || slice.lastActivity > current.lastActivity))
				current.lastActivity = slice.lastActivity;
			if (slice.rateLimit && (!current.rateLimit || slice.rateLimit.observedAt > current.rateLimit.observedAt))
				current.rateLimit = slice.rateLimit;
		}
		uncertain ||= !!slice.uncertain || !!slice.unresolved;
		const older = { ...slice.removedCodexDays, ...(slice.codexParserVersion === 1 ? slice.daily : {}) };
		for (const [date, totals] of Object.entries(older)) {
			uncertain = true;
			addTotals((daily[date] ??= emptyTotals()), totals);
		}
		const counts = new Map<string, number>();
		for (const event of [...(slice.codexEvents ?? []), ...(slice.retiredEvents ?? [])]) {
			const key = signature(event);
			const index = counts.get(key) ?? 0;
			counts.set(key, index + 1);
			const id = key + ":" + index;
			const group = observations.get(id) ?? new Map();
			observations.set(id, group);
			const rollout = event.rollout ?? "";
			const isLive = active && !!slice.daily[event.timestamp.slice(0, 10)];
			if (!group.has(rollout) || isLive) group.set(rollout, { event, active: isLive });
			if (!rollout) uncertain = true;
		}
	}
	for (const group of observations.values()) {
		if (group.size > 1) group.delete("");
		for (const { event, active } of group.values()) {
			const { timestamp, totals } = event;
			addTotals((daily[timestamp.slice(0, 10)] ??= emptyTotals()), totals);
			if (!active) continue;
			record(current, timestamp, totals);
			if (session && Date.parse(timestamp) >= cutoff) addTotals(session, totals);
		}
	}
	return { daily, session, slices: [current], uncertain };
}
