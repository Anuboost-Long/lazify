import { useEffect, useState } from "react";

import { DEFAULT_ACCOUNT_ID } from "@/shared/lib/agents/accounts-store";

// The active account is a preference for future launches. Resolve the account
// attached to this terminal, and never guess if its metadata is unavailable.
export function useMonitorAccount(runId: string | null, defaultLabel: string) {
	const [account, setAccount] = useState<{ runId: string; label: string } | null>(null);
	useEffect(() => {
		if (!runId) return;
		let current = true;
		async function lookup(id: string) {
			const accountId = await globalThis.lazify.agentRunAccount(id);
			if (!current || !accountId) return;
			const label =
				accountId === DEFAULT_ACCOUNT_ID
					? defaultLabel
					: (await globalThis.lazify.listAgentAccounts()).accounts.find((item) => item.id === accountId)?.label;
			if (current && label) setAccount({ runId: id, label });
		}
		void lookup(runId).catch(() => {
			if (current) setAccount(null);
		});
		return () => {
			current = false;
		};
	}, [runId, defaultLabel]);
	return account?.runId === runId ? account.label : null;
}
