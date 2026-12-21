import { currentOs, execFile } from "@/platform/exec";
import { readTextFile } from "@/platform/folders";
import { getJson } from "@/platform/http";
import { logWarn } from "@/shared/lib/diagnostics/logger";

import { agentHomes, DEFAULT_ACCOUNT_ID, type AgentHome } from "./accounts-store";
import { sha256Hex } from "./sha256";

/**
 * The 5-hour and 7-day percentages behind Claude Code's `/usage`.
 *
 * Claude Code mirrors its last reading into ~/.claude.json, but only writes it
 * while the CLI itself is running, so that copy is routinely hours stale — and
 * the limit is shared with claude.ai and the desktop app, whose usage never
 * touches this machine at all. Local transcripts cannot stand in for it either:
 * the windows are model-weighted, so tokens counted here do not convert to a
 * percentage. So the account is asked directly, exactly as `/usage` does, and
 * the cached file is kept only as an offline fallback.
 */

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
/** Named after the Keychain entry the Claude Code CLI stores its login under. */
const KEYCHAIN_SERVICE = "Claude Code-credentials";
/** Where the CLI keeps the same credentials when there is no Keychain. */
const CREDENTIALS_FILE = ".credentials.json";
const REQUEST_TIMEOUT_MS = 8_000;
/**
 * The panel refreshes every 15s, but the endpoint is metered and answers 429
 * long before that pays off — the percentages only move once per turn anyway.
 */
const LIVE_TTL_MS = 60_000;
/** How long to stop asking after the account turns us away. */
const COOLDOWN_MS = 5 * 60_000;

/**
 * An account's login sits under its own Keychain entry: the CLI suffixes the
 * service with the first 8 hex digits of the SHA-256 of its config folder.
 * Default has no folder variable, so it keeps the bare name.
 */
function keychainService({ accountId, folder }: AgentHome) {
	if (accountId === DEFAULT_ACCOUNT_ID) return KEYCHAIN_SERVICE;
	return `${KEYCHAIN_SERVICE}-${sha256Hex(folder).slice(0, 8)}`;
}

/** Default keeps its settings beside ~/.claude, not inside it. */
const configFile = ({ accountId, folder }: AgentHome) =>
	accountId === DEFAULT_ACCOUNT_ID ? `${folder}.json` : `${folder}/.claude.json`;

export interface UtilizationWindow {
	utilization?: number | null;
	resets_at?: string | null;
}

/** A weekly allowance that covers one model only, beside the account-wide one. */
export interface ScopedWeeklyWindow extends UtilizationWindow {
	scope: string;
}

interface UsageBody {
	five_hour?: UtilizationWindow | null;
	seven_day?: UtilizationWindow | null;
	limits?:
		| {
				kind?: string;
				percent?: number | null;
				percent_precise?: number | null;
				resets_at?: string | null;
				scope?: { model?: { display_name?: string | null } | null } | null;
		  }[]
		| null;
}

function scopedWeeklyOf(body: UsageBody): ScopedWeeklyWindow[] {
	return (body.limits ?? []).flatMap(({ kind, percent, percent_precise, resets_at, scope }) => {
		const model = scope?.model?.display_name;
		return kind === "weekly_scoped" && model
			? [{ scope: model, utilization: percent_precise ?? percent, resets_at }]
			: [];
	});
}

export interface ClaudeUtilization {
	observedAt: string;
	fiveHour: UtilizationWindow | null;
	sevenDay: UtilizationWindow | null;
	scopedWeekly?: ScopedWeeklyWindow[];
	/** False when this came from the stale on-disk copy rather than the account. */
	live: boolean;
}

interface StoredCredentials {
	claudeAiOauth?: { accessToken?: string; expiresAt?: number };
}

/**
 * The call in progress, so overlapping refreshes share one request instead of
 * queueing several. Cleared as soon as it settles: nothing is held between
 * refreshes, and each refresh reports the account as it is right then.
 */
interface AccountState {
	inFlight: Promise<ClaudeUtilization | null> | null;
	lastLive: ClaudeUtilization | null;
	nextAttemptMs: number;
}

const states = new Map<string, AccountState>();

const lastNote = new Map<string, string>();

function note(accountId: string, message: string, detail?: unknown) {
	if (lastNote.get(accountId) === message) return;
	lastNote.set(accountId, message);
	void logWarn("claude-usage", `${accountId}: ${message}`, detail);
}

const stateOf = (accountId: string) => {
	let state = states.get(accountId);
	if (!state) {
		state = { inFlight: null, lastLive: null, nextAttemptMs: 0 };
		states.set(accountId, state);
	}
	return state;
};

/**
 * The last reading the account itself gave us, and the moment we may ask again.
 * Kept across refreshes: a 429 says nothing about the numbers, so the previous
 * live answer stays a far better report than the copy Claude Code left on disk
 * hours ago.
 */

/**
 * The CLI's own OAuth token: Keychain on macOS, a plain file elsewhere. Read
 * only, and only ever sent to Anthropic — it is the same token, and the same
 * request, the CLI already makes on this machine.
 */
async function readAccessToken(home: AgentHome): Promise<string | null> {
	let raw: string | null = null;

	if ((await currentOs()) === "macos") {
		try {
			const { stdout } = await execFile("security", ["find-generic-password", "-s", keychainService(home), "-w"]);
			raw = stdout;
		} catch (error) {
			note(home.accountId, "Keychain read failed", String(error));
		}
	}

	if (raw === null) {
		try {
			raw = await readTextFile(`${home.folder}/${CREDENTIALS_FILE}`);
		} catch (error) {
			note(home.accountId, "no login found", String(error));
			return null;
		}
		if (raw === null) {
			note(home.accountId, "no login found");
			return null;
		}
	}

	try {
		const oauth = (JSON.parse(raw) as StoredCredentials).claudeAiOauth;
		if (!oauth?.accessToken) return null;

		// An expired token would only earn a 401; fall back without spending it.
		if (oauth.expiresAt && oauth.expiresAt <= Date.now()) {
			note(home.accountId, "login expired");
			return null;
		}

		return oauth.accessToken;
	} catch {
		return null;
	}
}

/** The percentages Claude Code last wrote to ~/.claude.json, however old. */
async function readCachedUtilization(home: AgentHome): Promise<ClaudeUtilization | null> {
	try {
		const cachedUsage = (
			JSON.parse((await readTextFile(configFile(home))) ?? "") as {
				cachedUsageUtilization?: {
					fetchedAtMs?: number;
					utilization?: UsageBody;
				};
			}
		).cachedUsageUtilization;

		if (!cachedUsage?.utilization) {
			note(home.accountId, "no cached reading on disk");
			return null;
		}

		// A window that has already reset says nothing about the one running now.
		const unexpired = (window: UtilizationWindow | null | undefined) => {
			if (!window) return null;
			const resetsMs = window.resets_at ? Date.parse(window.resets_at) : 0;
			return resetsMs && resetsMs <= Date.now() ? null : window;
		};

		return {
			observedAt: new Date(cachedUsage.fetchedAtMs ?? Date.now()).toISOString(),
			fiveHour: unexpired(cachedUsage.utilization.five_hour),
			sevenDay: unexpired(cachedUsage.utilization.seven_day),
			scopedWeekly: scopedWeeklyOf(cachedUsage.utilization),
			live: false,
		};
	} catch (error) {
		note(home.accountId, "cached reading unreadable", String(error));
		return null;
	}
}

async function fetchUtilization(home: AgentHome, state: AccountState): Promise<ClaudeUtilization | null> {
	const token = await readAccessToken(home);
	if (!token) return null;

	try {
		const response = await getJson(
			USAGE_URL,
			{
				Authorization: `Bearer ${token}`,
				"anthropic-beta": "oauth-2025-04-20",
			},
			REQUEST_TIMEOUT_MS,
		);

		if (!response.ok) {
			note(home.accountId, `usage request refused (${response.status})`);
			// Rate limited or rejected: stand down for a while rather than spending
			// every 15s refresh on another refusal.
			const retryAfter = Number(response.headers["retry-after"]);
			state.nextAttemptMs =
				Date.now() + (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : COOLDOWN_MS);
			return null;
		}

		const body = response.data as UsageBody;

		note(home.accountId, "reading live");
		return {
			observedAt: new Date().toISOString(),
			fiveHour: body.five_hour ?? null,
			sevenDay: body.seven_day ?? null,
			scopedWeekly: scopedWeeklyOf(body),
			live: true,
		};
	} catch (error) {
		note(home.accountId, "usage request failed", String(error));
		state.nextAttemptMs = Date.now() + COOLDOWN_MS;
		return null;
	}
}

/** True once a reading is old enough that the account may have moved on. */
function isFresh(reading: ClaudeUtilization | null, ttlMs: number): boolean {
	if (!reading) return false;
	const observedMs = Date.parse(reading.observedAt);
	return Number.isFinite(observedMs) && Date.now() - observedMs < ttlMs;
}

/**
 * Live percentages when the account can be reached, otherwise whatever Claude
 * Code last cached on disk. Null only when neither is available.
 */
export async function getClaudeUtilization(accountId = DEFAULT_ACCOUNT_ID): Promise<ClaudeUtilization | null> {
	const home = (await agentHomes("claude")).find((candidate) => candidate.accountId === accountId);
	if (!home) return null;
	const state = stateOf(accountId);

	// Still within the TTL, or told to back off: answer from what we already have
	// instead of asking again.
	if (isFresh(state.lastLive, LIVE_TTL_MS) || Date.now() < state.nextAttemptMs) {
		return state.lastLive ?? readCachedUtilization(home);
	}

	state.inFlight ??= fetchUtilization(home, state)
		.then((live) => {
			if (live) {
				state.lastLive = live;
				state.nextAttemptMs = 0;
			}
			return live ?? state.lastLive ?? readCachedUtilization(home);
		})
		.finally(() => {
			state.inFlight = null;
		});

	return state.inFlight;
}
