import type { AgentUsageReport } from "@/shared/types/agents";

import { agentHomes, DEFAULT_ACCOUNT_ID, listAgentAccounts } from "./accounts-store";
import { listAgentBudgets } from "./agent-limits-store";
import { getClaudeUtilization } from "./claude-usage-api";
import { getCodexRateLimit } from "./codex-usage-api";
import { listCustomAgents } from "./custom-agents-store";
import { writeCache } from "./usage/cache";
import { readLegacyUsage } from "./usage/day-store";
import { usageKey } from "./usage/key";
import { scanAgent } from "./usage/scan";
import { summarize } from "./usage/summarize";
import { listFiles } from "./usage/transcripts";

/**
 * Token usage read straight from the agent CLIs' own local transcripts:
 *   Claude Code — final assistant usage per message ID across each home.
 *   Codex — ~/.codex/sessions/<y>/<m>/<d>/rollout-*.jsonl, whose `token_count`
 *     events carry both per-turn usage and the account's rate-limit window.
 *
 * Transcripts run to hundreds of megabytes, so files are parsed once and their
 * daily totals cached by size/mtime. Growing files verify the full prior
 * prefix before parsing just the appended tail.
 */

/**
 * @param sinceIso when set, each agent's `session` totals cover only usage
 * recorded at or after that moment — the app passes the time the agent tab was
 * opened.
 * @param agentIds when set, only these agents are scanned. Walking a
 * transcript tree and asking an account API both cost real time, so the app
 * passes the agents it actually has open; an empty list means "all of them".
 */
export function getAgentUsage(sinceIso?: string, agentIds?: string[]): Promise<AgentUsageReport> {
	// Activity and manual refreshes share a persistent cursor. Never apply an
	// appended range twice or allow an older write to replace a newer one.
	const run = pending.then(() => collectUsage(sinceIso, agentIds));
	pending = run.then(
		() => undefined,
		() => undefined,
	);
	return run;
}

let pending: Promise<void> = Promise.resolve();

async function collectUsage(sinceIso?: string, agentIds?: string[]): Promise<AgentUsageReport> {
	const legacy = await readLegacyUsage();
	const wanted = agentIds && agentIds.length > 0 ? new Set(agentIds) : null;
	const includes = (agentId: string) => !wanted || wanted.has(agentId);

	const { accounts } = await listAgentAccounts();
	const labels = new Map(accounts.map(({ id, label }) => [id, label]));
	const budgets = await listAgentBudgets();
	const agents: AgentUsageReport["agents"] = [];

	// Live readers are authorized only for Default.
	const [claudeLimits, codexLimits] = await Promise.all([
		includes("claude") ? getClaudeUtilization() : null,
		includes("codex") ? getCodexRateLimit() : null,
	]);

	for (const agentId of ["claude", "codex"]) {
		if (!includes(agentId)) continue;

		const claude = agentId === "claude";
		const provider = claude ? "Claude" : "Codex";
		const homes = await agentHomes(agentId);
		for (const { accountId, folder } of homes) {
			const isDefault = accountId === DEFAULT_ACCOUNT_ID;
			const identity = isDefault ? { agentId } : { agentId, accountId };
			const account = isDefault ? "Default" : (labels.get(accountId) ?? accountId);
			const budgetKey = usageKey(identity);
			// Bare provider keys contain legacy combined history, even for Default.
			const key = `${agentId}:${accountId}`;
			const root = `${folder}/${claude ? "projects" : "sessions"}`;
			const files = await listFiles(root, claude ? 2 : 4);
			const {
				slices,
				daily: storedDaily,
				session: sessionTotals,
				uncertain,
			} = await scanAgent(agentId, key, root, files, sinceIso);
			await legacy.account(agentId, accountId, folder, root, storedDaily);

			agents.push({
				...summarize({
					agentId,
					label: homes.length > 1 ? `${provider} · ${account}` : provider,
					slices,
					storedDaily,
					sessionTotals,
					weeklyBudget: budgets[budgetKey] ?? null,
					blockBudget: budgets[`${budgetKey}#5h`] ?? null,
					reported: isDefault && claude ? claudeLimits : null,
					liveRateLimit: isDefault && !claude ? codexLimits : null,
				}),
				...identity,
				...(uncertain ? { uncertain } : {}),
			});
		}
	}
	const persistence = await writeCache();
	if (persistence) for (const agent of agents) agent.persistence = persistence;

	// Custom agents are arbitrary commands, so nothing local reports their usage.
	const customs = (await listCustomAgents())
		.filter(({ id }) => includes(id))
		.map(({ id, label }) =>
			summarize({
				agentId: id,
				label,
				slices: [],
				sessionTotals: null,
				weeklyBudget: budgets[id] ?? null,
				blockBudget: budgets[`${id}#5h`] ?? null,
			}),
		);

	const legacyOnly = legacy.finish();
	return {
		...(legacyOnly.length ? { legacyOnly } : {}),
		generatedAt: new Date().toISOString(),
		since: sinceIso ?? null,
		agents: [...agents, ...customs],
	};
}
