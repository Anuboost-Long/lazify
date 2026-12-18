import { useEffect, useState } from "react";

import { DEFAULT_ACCOUNT_ID, type AgentAccount } from "@/shared/lib/agents/accounts-store";
import type { AgentUsageReport, AgentUsageSummary } from "@/shared/types/lazify";

const profileOf = (agent: AgentUsageSummary) => agent.accountId ?? DEFAULT_ACCOUNT_ID;

function hasMetrics(agent: AgentUsageSummary) {
	return (
		agent.hasData ||
		agent.rateLimit != null ||
		agent.sessionWindow?.source === "reported" ||
		agent.weeklyBudget != null ||
		agent.blockBudget != null
	);
}

export function useUsageProfile(report: AgentUsageReport | null, defaultLabel: string) {
	const [selected, select] = useState<string | null>(null);
	const [directory, setDirectory] = useState<{ accounts: AgentAccount[]; activeId: string } | null>(null);
	const ids = new Set(report?.agents.map(profileOf));
	const profileKey = ids.size > 1 ? JSON.stringify([...ids].sort()) : null;

	// Read labels and the launch preference only when the set of profiles changes.
	// Never change the launch account when browsing historical usage.
	useEffect(() => {
		if (!profileKey) return;
		let current = true;
		const fallback = { accounts: [], activeId: DEFAULT_ACCOUNT_ID };
		async function load() {
			const value = await globalThis.lazify.listAgentAccounts();
			if (current) setDirectory(value);
		}
		void load().catch(() => {
			if (current) setDirectory(fallback);
		});
		return () => {
			current = false;
		};
	}, [profileKey]);

	// Keep the menu order independent of which provider refreshed first.
	const labels = new Map([[DEFAULT_ACCOUNT_ID, defaultLabel]]);
	for (const { id, label } of directory?.accounts ?? []) labels.set(id, label);
	for (const id of ids) if (!labels.has(id)) labels.set(id, id);
	const profiles = [...labels].filter(([id]) => ids.has(id)).map(([id, label]) => ({ id, label }));
	const pending = !!profileKey && !directory;
	const preferred = selected ?? directory?.activeId;
	const profileId =
		preferred && ids.has(preferred) ? preferred : ids.has(DEFAULT_ACCOUNT_ID) ? DEFAULT_ACCOUNT_ID : profiles[0]?.id;

	const providers = report?.agents.filter((agent) => profileOf(agent) === profileId && hasMetrics(agent)) ?? [];
	return { profiles, profileId, providers, select, pending };
}
