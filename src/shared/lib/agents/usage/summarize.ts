import type {
	AgentModelUsage,
	AgentRateLimit,
	AgentSessionWindow,
	AgentUsageSummary,
	TokenTotals,
} from "@/shared/types/agents";

import type { ClaudeUtilization } from "../claude-usage-api";
import { rateLimitWindow, toRateLimit as buildRateLimit } from "../rate-limit";
import { BLOCK_HOURS, currentBlock } from "./blocks";
import type { FileSlice } from "./cache";
import { DAILY_HISTORY_DAYS, addTotals, emptyTotals } from "./totals";

/**
 * Prefers the account's own 5-hour percentage when one is current, keeping the
 * locally derived token counts alongside it; otherwise falls back to the block
 * walked out of the transcripts.
 */
function sessionWindowFor(
	hourly: Record<string, TokenTotals>,
	hourlyFirst: Record<string, string>,
	blockBudget: number | null,
	reported: ClaudeUtilization | null,
): AgentSessionWindow | null {
	const derived = currentBlock(hourly, hourlyFirst, blockBudget);
	const window = reported?.fiveHour;

	if (!window || typeof window.utilization !== "number") return derived;

	const resetsAt = window.resets_at ? new Date(window.resets_at).toISOString() : null;
	const resetsMs = resetsAt ? Date.parse(resetsAt) : 0;

	// The cached window has already expired, so its percentage says nothing about
	// the block running now — the transcripts are the better answer.
	if (resetsMs && resetsMs <= Date.now()) return derived;

	return {
		source: "reported",
		startsAt: resetsMs
			? new Date(resetsMs - BLOCK_HOURS * 3_600_000).toISOString()
			: (derived?.startsAt ?? new Date().toISOString()),
		resetsAt: resetsAt ?? derived?.resetsAt ?? new Date().toISOString(),
		hours: BLOCK_HOURS,
		totals: derived?.totals ?? emptyTotals(),
		budget: blockBudget,
		usedPercent: window.utilization,
		observedAt: reported.observedAt,
	};
}

export interface SummarizeInput {
	agentId: string;
	label: string;
	slices: FileSlice[];
	/** Every day Lazify has stored, including ones the agent no longer keeps. */
	storedDaily?: Record<string, TokenTotals> | null;
	/** Per model family, the days of every turn whose model is known. */
	modelDaily?: Record<string, Record<string, TokenTotals>> | null;
	sessionTotals: TokenTotals | null;
	weeklyBudget: number | null;
	blockBudget: number | null;
	reported?: ClaudeUtilization | null;
	liveRateLimit?: AgentRateLimit | null;
}

/** Every scanned slice added together: the totals, and the newest of each snapshot. */
function foldSlices(slices: FileSlice[]) {
	const daily: Record<string, TokenTotals> = {};
	const hourly: Record<string, TokenTotals> = {};
	const hourlyFirst: Record<string, string> = {};
	let lastActivity: string | null = null;
	let rateLimit: AgentRateLimit | null = null;

	for (const slice of slices) {
		for (const [day, totals] of Object.entries(slice.daily)) {
			daily[day] ??= emptyTotals();
			addTotals(daily[day], totals);
		}

		for (const [hour, totals] of Object.entries(slice.hourly)) {
			hourly[hour] ??= emptyTotals();
			addTotals(hourly[hour], totals);
		}

		for (const [hour, first] of Object.entries(slice.hourlyFirst)) {
			if (!hourlyFirst[hour] || first < hourlyFirst[hour]) hourlyFirst[hour] = first;
		}

		if (slice.lastActivity && (!lastActivity || slice.lastActivity > lastActivity)) {
			lastActivity = slice.lastActivity;
		}

		// Keep the most recently observed limit snapshot.
		if (slice.rateLimit && (!rateLimit || slice.rateLimit.observedAt > rateLimit.observedAt)) {
			rateLimit = slice.rateLimit;
		}
	}

	return { daily, hourly, hourlyFirst, lastActivity, rateLimit };
}

export function summarize(input: SummarizeInput): AgentUsageSummary {
	const {
		agentId,
		label,
		slices,
		storedDaily = null,
		modelDaily = null,
		sessionTotals,
		weeklyBudget,
		blockBudget,
		reported = null,
		liveRateLimit = null,
	} = input;
	const folded = foldSlices(slices);
	const { hourly, hourlyFirst, lastActivity, rateLimit: scanned } = folded;
	const daily = storedDaily ?? folded.daily;
	// Unchanged transcripts skip parsing, but their reset times still advance.
	let rateLimit = scanned
		? buildRateLimit(
				scanned.windows.map(({ usedPercent, windowMinutes, resetsAt }) =>
					rateLimitWindow(usedPercent, windowMinutes, resetsAt),
				),
				scanned,
			)
		: null;

	const today = new Date().toISOString().slice(0, 10);
	const weekStart = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
	const historyStart = new Date(Date.now() - (DAILY_HISTORY_DAYS - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

	const allTime = emptyTotals();
	const week = emptyTotals();
	const history: { date: string; total: number }[] = [];

	for (const [day, totals] of Object.entries(daily)) {
		addTotals(allTime, totals);
		if (day >= weekStart) addTotals(week, totals);
		if (day >= historyStart) history.push({ date: day, total: totals.total });
	}

	const models: AgentModelUsage[] = Object.entries(modelDaily ?? {})
		.map(([name, days]) => {
			const usage = { name, today: days[today] ?? emptyTotals(), week: emptyTotals(), allTime: emptyTotals() };
			for (const [day, totals] of Object.entries(days)) {
				addTotals(usage.allTime, totals);
				if (day >= weekStart) addTotals(usage.week, totals);
			}
			return usage;
		})
		.sort((left, right) => right.week.total - left.week.total || right.allTime.total - left.allTime.total);

	history.sort((left, right) => left.date.localeCompare(right.date));

	// The account's own live window beats the snapshot left in the transcripts,
	// which is only as recent as the last time the agent happened to run.
	if (liveRateLimit) rateLimit = liveRateLimit;

	// A reported weekly window beats anything we could infer locally — unless it
	// has already reset, in which case its percentage is about a past week.
	const weeklyResetsMs = reported?.sevenDay?.resets_at ? Date.parse(reported.sevenDay.resets_at) : 0;
	const weeklyExpired = !!weeklyResetsMs && weeklyResetsMs <= Date.now();

	if (reported?.sevenDay && !weeklyExpired && typeof reported.sevenDay.utilization === "number") {
		rateLimit = buildRateLimit(
			[
				rateLimitWindow(reported.sevenDay.utilization, 7 * 24 * 60, reported.sevenDay.resets_at ?? null),
				...(reported.scopedWeekly ?? []).map(({ scope, utilization, resets_at }) => {
					const window = rateLimitWindow(utilization, 7 * 24 * 60, resets_at ?? null);
					return window && { ...window, scope };
				}),
			],
			{ source: "reported", planType: null, observedAt: reported.observedAt },
		);
	}

	// No reported window? Fall back to the user's own weekly budget, if set.
	if (!rateLimit && weeklyBudget) {
		rateLimit = buildRateLimit([rateLimitWindow(Math.min((week.total / weeklyBudget) * 100, 100), 7 * 24 * 60, null)], {
			source: "budget",
			planType: null,
			observedAt: new Date().toISOString(),
		});
	}

	return {
		agentId,
		label,
		hasData: allTime.total > 0,
		session: sessionTotals ?? emptyTotals(),
		today: daily[today] ?? emptyTotals(),
		week,
		allTime,
		history,
		lastActivity,
		rateLimit,
		weeklyBudget,
		blockBudget,
		sessionWindow: sessionWindowFor(hourly, hourlyFirst, blockBudget, reported),
		...(models.length ? { models } : {}),
	};
}

/**
 * @param sinceIso when set, each agent's `session` totals cover only usage
 * recorded at or after that moment — the app passes the time the agent tab was
 * opened.
 * @param agentIds when set, only these agents are scanned. Walking a
 * transcript tree and asking an account API both cost real time, so the app
 * passes the agents it actually has open; an empty list means "all of them".
 */
