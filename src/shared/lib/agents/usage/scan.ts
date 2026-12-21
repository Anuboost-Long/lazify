import { fileStat, readFileSlice } from "@/platform/folders";

import {
	CLAUDE_HISTORY_PARSER_VERSION,
	CLAUDE_PARSER_VERSION,
	CODEX_PARSER_VERSION,
	type FileSlice,
	emptySlice,
	markCacheChanged,
	readCache,
} from "./cache";
import { claudeAccount } from "./claude-messages";
import { codexAccount, reconcileCodex } from "./codex-events";
import { isTranscriptPath } from "./day-store";
import { HOURLY_HISTORY_DAYS, hourKey, pruneHourly } from "./totals";
import { parseClaudeLine, parseCodexLine, readLines } from "./transcripts";

// Preserve the v4 checksum format. The old and new prefixes share every
// complete 1 MiB block. Only the block crossing the old EOF needs two digests.
async function checksums(path: string, size: number, previousSize?: number) {
	const parts: string[] = [];
	async function finish(last = "") {
		const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("") + last));
		return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
	}
	async function block(bytes: Uint8Array<ArrayBuffer>) {
		const digest = await crypto.subtle.digest("SHA-256", bytes);
		return String.fromCharCode(...new Uint8Array(digest));
	}

	let previous: string | undefined;
	for (let start = 0; start < size;) {
		const length = Math.min(size - start, 1024 * 1024);
		const bytes = (await readFileSlice(path, start, length)).slice(0, length);
		if (bytes.length !== length) throw new Error("Usage file changed while reading");
		if (previousSize !== undefined && previousSize >= start && previousSize < start + length) {
			previous = await finish(previousSize === start ? "" : await block(bytes.subarray(0, previousSize - start)));
		}
		parts.push(await block(bytes));
		start += length;
	}
	return { previous, current: await finish() };
}

async function readObservation(
	path: string,
	cached: FileSlice | undefined,
	parse: typeof parseClaudeLine,
	claude: boolean,
) {
	const stat = await fileStat(path);
	// Early parser-2 upgrades could archive an opening balance as a missing day.
	const needsBaselines = !claude && cached?.removedCodexDays && cached.baselineIndexComplete !== true;
	if (cached?.size === stat.size && cached.mtimeMs === stat.modifiedMs && cached.prefixHash && !needsBaselines) return;

	const verify = cached && !needsBaselines && stat.size > cached.size && cached.prefixHash;
	const hashes = await checksums(path, stat.size, verify ? cached.size : undefined);
	const append = !!cached && !!verify && cached.prefixHash === hashes.previous;
	const slice = append ? structuredClone(cached) : emptySlice();
	slice.offset = await readLines(path, slice.offset, (line) => parse(line, slice), stat.size, slice.size);
	const after = await fileStat(path);
	if (after.size !== stat.size || after.modifiedMs !== stat.modifiedMs)
		throw new Error("Usage file changed while reading");
	slice.prefixHash = hashes.current;
	slice.size = stat.size;
	slice.mtimeMs = stat.modifiedMs;
	return { slice, append };
}

/** The v4 store is a ledger of per-file contributions. Deleted files retain
 * history, but only current files can supply sessions, blocks or live limits. */
export async function scanAgent(agentId: string, key: string, root: string, files: string[], since?: string) {
	const store = await readCache();
	const agentCache = (store.agents[key] ??= {});
	const seen = new Set<string>();
	const removed = store.removedClaude?.[key] ?? {};
	const claude = agentId === "claude";
	const parse = claude ? parseClaudeLine : parseCodexLine;
	const compatible = (slice: FileSlice) =>
		claude ? slice.claudeParserVersion === CLAUDE_PARSER_VERSION : slice.codexParserVersion === CODEX_PARSER_VERSION;
	const cutoffHour = hourKey(new Date(Date.now() - HOURLY_HISTORY_DAYS * 86_400_000).toISOString());

	let incomplete = false;
	for (const path of files) {
		const prior = agentCache[path];
		const cached = prior && compatible(prior) ? prior : undefined;
		let observation;
		try {
			observation = await readObservation(path, cached, parse, claude);
		} catch {
			// Keep the prior ledger for history only. A later refresh retries
			// from its original cursor, without exposing a partial live reading.
			incomplete = true;
			continue;
		}
		if (observation) {
			const { slice, append } = observation;
			if (cached?.unresolved && !append) slice.unresolved = { ...cached.unresolved };
			if (cached && !append && claude) {
				for (const [id, message] of Object.entries(cached.claudeMessages ?? {})) {
					if (!id.startsWith("id:") || slice.claudeMessages?.[id]) continue;
					const old = removed[id];
					if (
						!old ||
						message.timestamp > old.timestamp ||
						(message.timestamp === old.timestamp && cached.mtimeMs > old.modified)
					) {
						removed[id] = { ...message, modified: cached.mtimeMs };
					}
				}
				(store.removedClaude ??= {})[key] = removed;
			}
			if (claude && cached && (!append || cached.retiredAnonymous)) {
				// Older ledgers hid superseded anonymous rows behind the current
				// day. Discard those rows before retiring the newer observations.
				const retired = Object.fromEntries(
					Object.entries(cached.retiredAnonymous ?? {}).filter(
						([, message]) => !cached.daily[message.timestamp.slice(0, 10)],
					),
				);
				for (const [id, message] of Object.entries(append ? {} : (cached.claudeMessages ?? {}))) {
					if (id.startsWith("line:")) retired[message.timestamp.slice(0, 10) + ":" + id] = message;
				}
				for (const [id, message] of Object.entries(retired)) {
					const day = message.timestamp.slice(0, 10);
					if (!slice.daily[day]) continue;
					// Save an overlapping snapshot for audit only. Never revive it after another shrink.
					if (cached.daily[day]) (slice.unresolved ??= {})[day] = cached.daily[day];
					delete retired[id];
				}
				if (Object.keys(retired).length) slice.retiredAnonymous = retired;
				else delete slice.retiredAnonymous;
			}
			if (!claude && prior && (cached || prior.codexParserVersion === 1)) reconcileCodex(prior, slice, append);
			if (claude) slice.claudeParserVersion = CLAUDE_PARSER_VERSION;
			else {
				slice.codexParserVersion = CODEX_PARSER_VERSION;
				if (!append) slice.baselineIndexComplete = true;
			}
			agentCache[path] = slice;
			markCacheChanged();
		}
		seen.add(path);
		pruneHourly(agentCache[path], cutoffHour);
	}

	const history = Object.fromEntries(
		Object.entries(agentCache).filter(
			([path, slice]) =>
				(compatible(slice) ||
					(claude ? slice.claudeParserVersion === CLAUDE_HISTORY_PARSER_VERSION : slice.codexParserVersion === 1)) &&
				(seen.has(path) || isTranscriptPath(root, path)),
		),
	);
	const account = claude
		? claudeAccount(history, seen, removed, since)
		: { ...codexAccount(history, seen, since), modelDaily: null };
	pruneHourly(account.slices[0], cutoffHour);
	account.uncertain ||= incomplete;
	return account;
}
