import { appDataPath, readTextFile, writeTextFile } from "@/platform/folders";
import { inTurn } from "@/shared/lib/in-turn";

/**
 * Weekly token budgets the user sets by hand.
 *
 * Only Codex reports a real rate-limit window in its transcripts; for every
 * other agent a budget is the only way to show "how much of my allowance is
 * gone", so it is stored here and compared against the rolling 7-day total.
 */

export type AgentTokenBudgets = Record<string, number>;

async function storeFilePath(): Promise<string> {
	return `${await appDataPath()}/agent-token-budgets.json`;
}

async function readBudgets(): Promise<AgentTokenBudgets> {
	const text = await readTextFile(await storeFilePath());
	if (text == null) return {};
	const parsed = JSON.parse(text);
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid token budget store");
	return parsed;
}

export async function listAgentBudgets(): Promise<AgentTokenBudgets> {
	try {
		return await readBudgets();
	} catch {
		return {};
	}
}

const oneChangeAtATime = inTurn();

/** A budget of 0 or less clears the entry. */
export function setAgentBudget(agentId: string, weeklyTokens: number): Promise<AgentTokenBudgets> {
	return oneChangeAtATime(async () => {
		const budgets = await readBudgets();

		if (weeklyTokens > 0) {
			budgets[agentId] = Math.round(weeklyTokens);
		} else {
			delete budgets[agentId];
		}

		await writeTextFile(await storeFilePath(), JSON.stringify(budgets, null, 2));

		return budgets;
	});
}
