import { appDataPath, readTextFile, writeTextFile } from "@/platform/folders";
import type { AgentRateLimit, TokenTotals } from "@/shared/types/agents";

/** Bumped whenever a cached slice's shape changes, which invalidates the file. */
const CACHE_VERSION = 4;

export const CLAUDE_PARSER_VERSION = 3;
/** Its slices hold the same counts, only without each turn's model. */
export const CLAUDE_HISTORY_PARSER_VERSION = 2;
export const CODEX_PARSER_VERSION = 2;
export interface ClaudeMessage {
	timestamp: string;
	totals: TokenTotals;
	model?: string;
}

export type RemovedMessage = ClaudeMessage & { modified: number };

export interface CodexEvent {
	timestamp: string;
	totals: TokenTotals;
	balance?: number;
	rollout?: string;
}

export interface FileSlice {
	size: number;
	mtimeMs: number;
	/** A checksum of the full previous file, never raw transcript text. */
	prefixHash?: string;
	codexEvents?: CodexEvent[];
	retiredEvents?: CodexEvent[];
	rollout?: string;
	uncertain?: boolean;
	baselineDays?: Record<string, true>;
	/** Older cursors may contain only baselines observed after an append. */
	baselineIndexComplete?: boolean;
	// Previous observations without a safe same-day match remain outside totals.
	unresolved?: Record<string, TokenTotals>;
	retiredAnonymous?: Record<string, ClaudeMessage>;
	/** Bytes already folded into `daily`; the tail after it is what we re-read. */
	offset: number;
	daily: Record<string, TokenTotals>;
	/** Keyed "YYYY-MM-DDTHH" (UTC), pruned to the last few days. */
	hourly: Record<string, TokenTotals>;
	/** Earliest timestamp seen in each of those hours, so blocks start exactly. */
	hourlyFirst: Record<string, string>;
	lastActivity: string | null;
	rateLimit: AgentRateLimit | null;
	/** Only IDs, timestamps and token counts, never message content. */
	claudeMessages?: Record<string, ClaudeMessage>;
	claudeParserVersion?: number;
	anonymousCount?: number;
	/** Per-file cursor for cumulative Codex token_count events. */
	codexCumulative?: TokenTotals;
	codexParserVersion?: number;
	/** Pre-event ledger days without surviving event detail. */
	removedCodexDays?: Record<string, TokenTotals>;
	/** Set for session scans: entries older than this are ignored. */
	since?: string;
}

interface UsageCache {
	version?: number;
	agents: Record<string, Record<string, FileSlice>>;
	/** Per account and stable message ID, outside the live file cursors. */
	removedClaude?: Record<string, Record<string, RemovedMessage>>;
}

export function emptySlice(): FileSlice {
	return {
		size: 0,
		mtimeMs: 0,
		offset: 0,
		daily: {},
		hourly: {},
		hourlyFirst: {},
		lastActivity: null,
		rateLimit: null,
	};
}

let cache: UsageCache | null = null;
let dirty = false;

export function markCacheChanged() {
	dirty = true;
}

let destination: string | undefined;
let status: "recovery" | "volatile" | undefined;

function supportedEvents(events: CodexEvent[] | undefined) {
	return (
		events === undefined ||
		(Array.isArray(events) &&
			events.every((event) => typeof event?.timestamp === "string" && Number.isFinite(event.totals?.total)))
	);
}

// A compatible envelope can still contain a future parser's history.
// Leave the entire file alone if its slices cannot safely be updated.
function supported(cache: UsageCache) {
	if (
		cache?.version !== CACHE_VERSION ||
		!cache.agents ||
		typeof cache.agents !== "object" ||
		Array.isArray(cache.agents)
	)
		return false;
	for (const files of Object.values(cache.agents)) {
		if (!files || typeof files !== "object" || Array.isArray(files)) return false;
		for (const slice of Object.values(files)) {
			if (
				!slice?.daily ||
				!slice.hourly ||
				!slice.hourlyFirst ||
				!Number.isFinite(slice.size) ||
				(slice.codexParserVersion ?? 0) > CODEX_PARSER_VERSION ||
				(slice.claudeParserVersion ?? 0) > CLAUDE_PARSER_VERSION ||
				!supportedEvents(slice.codexEvents) ||
				!supportedEvents(slice.retiredEvents) ||
				(slice.rateLimit != null &&
					(!Array.isArray(slice.rateLimit.windows) ||
						slice.rateLimit.windows.some((window) => !Number.isFinite(window?.usedPercent))))
			)
				return false;
		}
	}
	return true;
}

async function load(path: string): Promise<UsageCache | undefined> {
	try {
		const text = await readTextFile(path);
		const parsed = text == null ? { version: CACHE_VERSION, agents: {} } : JSON.parse(text);
		if (supported(parsed)) return parsed;
	} catch {
		// Never overwrite a ledger we cannot interpret.
	}
}

function hasHistory(ledger: UsageCache) {
	// A zero-byte cursor can still hold retired history after a truncation.
	const populated = (records?: object) => !!records && Object.keys(records).length > 0;
	if (Object.values(ledger.removedClaude ?? {}).some(populated)) return true;
	return Object.values(ledger.agents).some((files) =>
		Object.values(files).some(
			(slice) =>
				slice.size > 0 ||
				slice.codexEvents?.length ||
				slice.retiredEvents?.length ||
				[slice.daily, slice.removedCodexDays, slice.claudeMessages, slice.retiredAnonymous, slice.unresolved].some(
					populated,
				),
		),
	);
}

export async function readCache(): Promise<UsageCache> {
	if (cache) return cache;
	try {
		const base = (await appDataPath()) + "/agent-usage-corrected-v4";
		const primaryPath = base + ".json";
		const recoveryPath = base + "-recovery.json";
		const primary = await load(primaryPath);
		// A missing primary loads as an empty ledger. Do not let it shadow
		// recovery history. Never merge ledgers with potentially overlapping IDs.
		if (!primary || !hasHistory(primary)) {
			const recovery = await load(recoveryPath);
			if (recovery && (!primary || hasHistory(recovery))) {
				destination = recoveryPath;
				status = "recovery";
				return (cache = recovery);
			}
		}
		if (primary) {
			destination = primaryPath;
			return (cache = primary);
		}
	} catch {
		// The app data folder itself may be unavailable.
	}
	status = "volatile";
	return (cache = { version: CACHE_VERSION, agents: {} });
}

export async function writeCache() {
	if (cache && destination && dirty) {
		try {
			await writeTextFile(destination, JSON.stringify(cache));
			dirty = false;
		} catch {
			// Retain dirty data for retry and surface this refresh's failed write.
			return "volatile" as const;
		}
	}
	return status;
}
