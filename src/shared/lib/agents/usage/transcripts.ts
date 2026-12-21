import { listFolder, readFileSlice } from "@/platform/folders";
import type { TokenTotals } from "@/shared/types/agents";

import type { FileSlice } from "./cache";
import { recordClaudeMessage } from "./claude-messages";
import { RawRateWindow, toRateLimit } from "./reported";
import { record } from "./totals";

const CHUNK_BYTES = 1024 * 1024;

export async function listFiles(root: string, depth: number): Promise<string[]> {
	let entries;

	try {
		entries = await listFolder(root);
	} catch {
		return [];
	}

	const nested = await Promise.all(
		entries.map(async (entry) => {
			if (entry.kind === "folder") return depth > 0 ? listFiles(entry.path, depth - 1) : [];

			return entry.kind === "file" && entry.name.endsWith(".jsonl") ? [entry.path] : [];
		}),
	);

	return nested.flat();
}

/** Return the last complete byte offset. A partially written JSON value,
 * including a split UTF-8 character, is read again on the next append. */
export async function readLines(
	filePath: string,
	start: number,
	onLine: (line: string) => void,
	end = Infinity,
	previousSize = start,
): Promise<number> {
	const decoder = new TextDecoder();
	let pending = "";
	let offset = start;
	let lineStart = start;
	let retryBytes = previousSize - start;

	function emit(line: string, tail: boolean) {
		if (tail || retryBytes > 0) {
			try {
				JSON.parse(line);
			} catch {
				// A writer may abandon a partial line and append a whole event.
				if (!retryBytes) return false;
				line = new TextDecoder().decode(new TextEncoder().encode(line).subarray(retryBytes));
				try {
					// A number or nested JSON object may just be another fragment.
					const appended = JSON.parse(line);
					if (typeof appended?.timestamp !== "string") return false;
				} catch {
					return false;
				}
			} finally {
				retryBytes = 0;
			}
		}
		onLine(line);
		return true;
	}

	while (offset < end) {
		const length = Math.min(CHUNK_BYTES, end - offset);
		const chunk = (await readFileSlice(filePath, offset, length)).subarray(0, length);
		if (Number.isFinite(end) && chunk.length !== length) throw new Error("Usage file changed while reading");
		if (!chunk.length) break;
		const boundary = Math.max(chunk.lastIndexOf(10), chunk.lastIndexOf(13));
		if (boundary >= 0) lineStart = offset + boundary + 1;
		offset += chunk.length;
		const lines = (pending + decoder.decode(chunk, { stream: true })).split(/\r\n|\n|\r/);
		pending = lines.pop() ?? "";
		for (const line of lines) if (line) emit(line, false);
	}
	pending += decoder.decode();
	return pending && !emit(pending, true) ? lineStart : offset;
}

export function parseClaudeLine(line: string, slice: FileSlice): void {
	// Cheap reject before the JSON parse — most lines carry no usage at all.
	if (!line.includes('"usage"')) return;

	try {
		const entry = JSON.parse(line) as {
			type?: string;
			timestamp?: string;
			message?: {
				id?: string;
				model?: string;
				usage?: {
					input_tokens?: number;
					output_tokens?: number;
					cache_read_input_tokens?: number;
					cache_creation_input_tokens?: number;
				};
			};
		};

		const usage = entry.message?.usage;
		if (entry.type !== "assistant" || !usage || !entry.timestamp) return;
		const timestamp = new Date(entry.timestamp).toISOString();
		if (slice.since && Date.parse(timestamp) < Date.parse(slice.since)) return;

		const input = usage.input_tokens ?? 0;
		const output = usage.output_tokens ?? 0;
		const cacheRead = usage.cache_read_input_tokens ?? 0;
		const cacheWrite = usage.cache_creation_input_tokens ?? 0;

		recordClaudeMessage(
			slice,
			entry.message?.id,
			timestamp,
			{
				input,
				output,
				cacheRead,
				cacheWrite,
				total: input + output + cacheRead + cacheWrite,
				messages: 1,
			},
			entry.message?.model,
		);

		if (!slice.lastActivity || timestamp > slice.lastActivity) {
			slice.lastActivity = timestamp;
		}
	} catch {
		// Half-written trailing line; the next scan picks it up.
	}
}

interface CodexUsage {
	input_tokens?: number;
	cached_input_tokens?: number;
	output_tokens?: number;
	total_tokens?: number;
}

function codexTotals(raw: CodexUsage): TokenTotals {
	const cacheRead = raw.cached_input_tokens ?? 0;
	const input = Math.max(0, (raw.input_tokens ?? 0) - cacheRead);
	const output = raw.output_tokens ?? 0;
	return {
		input,
		output,
		cacheRead,
		cacheWrite: 0,
		total: raw.total_tokens ?? input + output + cacheRead,
		messages: 1,
	};
}

/** Limit updates can repeat the previous turn. Advance the cursor even before
 * the session cutoff so the first in-session delta excludes earlier turns. */
function codexTurn(slice: FileSlice, cumulative?: CodexUsage, last?: CodexUsage): TokenTotals | null {
	if (!cumulative) return last ? codexTotals(last) : null;
	const previous = slice.codexCumulative;
	const next = codexTotals(cumulative);
	slice.codexCumulative = next;
	if (!previous || next.total < previous.total) {
		// A resumed rollout may begin at a balance carried from another file.
		if (!last && next.total) slice.uncertain = true;
		return last ? codexTotals(last) : null;
	}
	if (previous.total === next.total) return null;
	if (last) {
		const turn = codexTotals(last);
		if (turn.total === next.total - previous.total) return turn;
	}
	return {
		input: Math.max(0, next.input - previous.input),
		output: Math.max(0, next.output - previous.output),
		cacheRead: Math.max(0, next.cacheRead - previous.cacheRead),
		cacheWrite: 0,
		total: next.total - previous.total,
		messages: 1,
	};
}

export function parseCodexLine(line: string, slice: FileSlice): void {
	if (!line.includes('"token_count"') && !line.includes('"session_meta"')) return;

	try {
		const entry = JSON.parse(line) as {
			type?: string;
			timestamp?: string;
			payload?: {
				id?: string;
				type?: string;
				info?: {
					last_token_usage?: CodexUsage;
					total_token_usage?: CodexUsage;
				};
				rate_limits?: {
					limit_id?: string | null;
					primary?: RawRateWindow | null;
					secondary?: RawRateWindow | null;
					plan_type?: string | null;
				} | null;
			};
		};

		if (entry.type === "session_meta" && typeof entry.payload?.id === "string" && entry.payload.id) {
			if (slice.rollout && slice.rollout !== entry.payload.id) delete slice.codexCumulative;
			slice.rollout = entry.payload.id;
			return;
		}
		if (entry.payload?.type !== "token_count" || !entry.timestamp) return;
		const info = entry.payload.info;
		const previous = slice.codexCumulative;
		const turn = codexTurn(slice, info?.total_token_usage, info?.last_token_usage);
		if (
			!turn &&
			info?.total_token_usage &&
			slice.codexCumulative &&
			(!previous || previous.total > slice.codexCumulative.total)
		) {
			(slice.baselineDays ??= {})[new Date(entry.timestamp).toISOString().slice(0, 10)] = true;
		}
		if (slice.since && Date.parse(entry.timestamp) < Date.parse(slice.since)) return;
		if (turn && turn.total > 0) {
			const timestamp = new Date(entry.timestamp).toISOString();
			(slice.codexEvents ??= []).push({
				timestamp,
				totals: turn,
				rollout: slice.rollout,
				balance: info?.total_token_usage ? slice.codexCumulative?.total : undefined,
			});
			record(slice, timestamp, turn);
		}

		if (!slice.lastActivity || entry.timestamp > slice.lastActivity) {
			slice.lastActivity = entry.timestamp;
		}

		const limits = entry.payload.rate_limits;

		// Additional model-specific pools are not the account's Codex quota.
		if (limits && (!limits.limit_id || limits.limit_id === "codex")) {
			const limit = toRateLimit([limits.primary, limits.secondary], limits.plan_type ?? null, entry.timestamp);

			if (limit && (!slice.rateLimit || limit.observedAt >= slice.rateLimit.observedAt)) slice.rateLimit = limit;
		}
	} catch {
		// Same as above: skip unparseable lines.
	}
}
