import type { TokenTotals } from "@/shared/types/agents";

import { type ClaudeMessage, type RemovedMessage, type FileSlice, emptySlice } from "./cache";
import { addTotals, emptyTotals, hourKey, record } from "./totals";

function remove(buckets: Record<string, TokenTotals>, key: string, prior: TokenTotals) {
	const bucket = buckets[key];
	if (!bucket) return;
	for (const field of Object.keys(prior) as (keyof TokenTotals)[]) bucket[field] -= prior[field];
	if (!bucket.messages) delete buckets[key];
}

/** "claude-fable-5-2" is "Fable", the name the account's own limits use. Ids without a family are left out. */
export function modelFamily(model: string) {
	const family = /^claude-([a-z]+)/.exec(model)?.[1];
	return family ? family[0].toUpperCase() + family.slice(1) : null;
}

/** A stream update replaces the preceding snapshot, including downward corrections. */
export function recordClaudeMessage(
	slice: FileSlice,
	id: string | undefined,
	timestamp: string,
	totals: TokenTotals,
	model?: string,
) {
	const messages = (slice.claudeMessages ??= {});
	const key = id ? "id:" + id : "line:" + (slice.anonymousCount = (slice.anonymousCount ?? 0) + 1);
	const prior = messages[key];
	if (prior) {
		remove(slice.daily, prior.timestamp.slice(0, 10), prior.totals);
		const hour = hourKey(prior.timestamp);
		remove(slice.hourly, hour, prior.totals);
		if (!slice.hourly[hour]) delete slice.hourlyFirst[hour];
	}
	messages[key] = model ? { timestamp, totals, model } : { timestamp, totals };
	record(slice, timestamp, totals);
}

/** Materialize the account once, after all files have been scanned. Copied
 * messages can appear in several transcripts. Never compare IDs across homes. */
export function claudeAccount(
	files: Record<string, FileSlice>,
	live: Set<string>,
	removed: Record<string, RemovedMessage>,
	since?: string,
) {
	let uncertain = false;
	const messages = new Map<string, { message: ClaudeMessage; active: boolean; modified: number }>();
	const current = emptySlice();
	const daily: Record<string, TokenTotals> = {};
	const modelDaily: Record<string, Record<string, TokenTotals>> = {};
	const session = since ? emptyTotals() : null;
	const cutoff = since ? Date.parse(since) : 0;
	for (const [path, slice] of Object.entries(files)) {
		const active = live.has(path);
		uncertain ||= !!slice.unresolved;
		const counts = new Map<string, number>();
		function anonymousKey(message: ClaudeMessage) {
			const token = JSON.stringify([message.timestamp, message.totals]);
			const index = counts.get(token) ?? 0;
			counts.set(token, index + 1);
			return "anonymous:" + token + ":" + index;
		}
		for (const message of Object.values(slice.retiredAnonymous ?? {})) {
			uncertain = true;
			if (slice.daily[message.timestamp.slice(0, 10)]) continue;
			const identity = anonymousKey(message);
			if (!messages.has(identity)) messages.set(identity, { message, active: false, modified: 0 });
		}
		for (const [key, message] of Object.entries(slice.claudeMessages ?? {})) {
			if (key.startsWith("line:")) uncertain = true;
			const identity = key.startsWith("id:") ? key : anonymousKey(message);
			const prior = messages.get(identity);
			if (
				!prior ||
				(active && !prior.active) ||
				(active === prior.active &&
					(message.timestamp > prior.message.timestamp ||
						(message.timestamp === prior.message.timestamp && slice.mtimeMs > prior.modified)))
			) {
				messages.set(identity, { message, active, modified: slice.mtimeMs });
			}
		}
	}
	// Returning IDs supersede the archive even when their new final usage is
	// smaller. Only history gets the missing records, never live blocks.
	for (const [key, message] of Object.entries(removed)) {
		const current = messages.get(key);
		if (current?.active) delete removed[key];
		else if (
			!current ||
			message.timestamp > current.message.timestamp ||
			(message.timestamp === current.message.timestamp && message.modified > current.modified)
		) {
			messages.set(key, { message, active: false, modified: message.modified });
		}
	}
	for (const {
		message: { timestamp, totals, model },
		active,
	} of messages.values()) {
		const day = timestamp.slice(0, 10);
		addTotals((daily[day] ??= emptyTotals()), totals);
		const family = model && modelFamily(model);
		if (family) addTotals(((modelDaily[family] ??= {})[day] ??= emptyTotals()), totals);
		if (!active) continue;
		record(current, timestamp, totals);
		if (session && Date.parse(timestamp) >= cutoff) addTotals(session, totals);
		if (!current.lastActivity || timestamp > current.lastActivity) current.lastActivity = timestamp;
	}
	return { slices: [current], daily, modelDaily, session, uncertain };
}
