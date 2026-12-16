import { useCallback, useEffect, useState } from "react";

import type { AgentUsageReport } from "@/shared/types/lazify";

const SESSION_STARTED_AT = new Date().toISOString();

export function useAgentUsage(isOpen: boolean, agentIds: string[] = []) {
	const [report, setReport] = useState<AgentUsageReport | null>(null);
	const [loading, setLoading] = useState(false);

	// Open tabs determine display order, not which histories are available.
	const agentKey = agentIds.join(",");

	const refresh = useCallback(async () => {
		setLoading(true);
		try {
			const fresh = await globalThis.lazify.getAgentUsage(SESSION_STARTED_AT);
			const open = new Set(agentKey.split(","));
			const agents = [...fresh.agents].sort((a, b) => Number(open.has(b.agentId)) - Number(open.has(a.agentId)));
			setReport({ ...fresh, agents });
		} finally {
			setLoading(false);
		}
	}, [agentKey]);

	const refreshAgent = useCallback(async (agentId: string) => {
		const fresh = await globalThis.lazify.getAgentUsage(SESSION_STARTED_AT, [agentId]);
		setReport((previous) => {
			if (!previous) return fresh;
			const agents = previous.agents.filter((agent) => agent.agentId !== agentId);
			const index = previous.agents.findIndex((agent) => agent.agentId === agentId);
			agents.splice(index < 0 ? agents.length : index, 0, ...fresh.agents);
			const legacyOnly = [
				...(previous.legacyOnly ?? []).filter((group) => group.agentId !== agentId),
				...(fresh.legacyOnly ?? []),
			];
			return { ...previous, generatedAt: fresh.generatedAt, agents, legacyOnly };
		});
	}, []);

	const setBudget = useCallback(
		async (agentId: string, weeklyTokens: number) => {
			await globalThis.lazify.setAgentBudget(agentId, weeklyTokens);
			await refresh();
		},
		[refresh],
	);

	useEffect(() => {
		if (!isOpen) return;

		void refresh();

		return globalThis.lazify.onAgentActivity(({ agentId }) => {
			void refreshAgent(agentId);
		});
	}, [isOpen, refresh, refreshAgent, agentKey]);

	return { report, loading, refresh, setBudget, sessionStartedAt: SESSION_STARTED_AT };
}
