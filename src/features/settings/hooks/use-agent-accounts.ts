import { useCallback, useEffect, useState } from "react";

import { DEFAULT_ACCOUNT_ID, type AgentAccount } from "@/shared/lib/agents/accounts-store";
import type { AgentUsageReport } from "@/shared/types/lazify";

export type AccountDetails = Awaited<ReturnType<typeof globalThis.lazify.listAccountDetails>>;
type Usage = { status: "loading" } | { status: "failed" } | { status: "ready"; report: AgentUsageReport };

export function useAgentAccounts() {
	const [accounts, setAccounts] = useState<AgentAccount[]>([]);
	const [activeId, setActiveId] = useState(DEFAULT_ACCOUNT_ID);
	const [details, setDetails] = useState<AccountDetails>([]);
	const [usage, setUsage] = useState<Usage>({ status: "loading" });

	const loadAccounts = useCallback(async () => {
		const stored = await globalThis.lazify.listAgentAccounts();
		setAccounts(stored.accounts);
		setActiveId(stored.activeId);
	}, []);

	const loadUsage = useCallback(async () => {
		setUsage({ status: "loading" });
		try {
			setUsage({ status: "ready", report: await globalThis.lazify.getAgentUsage() });
		} catch {
			setUsage({ status: "failed" });
		}
	}, []);

	useEffect(() => {
		void loadAccounts();
		void loadUsage();
		void globalThis.lazify.listAccountDetails().then(setDetails);
	}, [loadAccounts, loadUsage]);

	const rename = async (accountId: string, label: string) => {
		await globalThis.lazify.renameAgentAccount(accountId, label);
		await loadAccounts();
	};

	const remove = async (accountId: string) => {
		await globalThis.lazify.removeAgentAccount(accountId);
		await loadAccounts();
	};

	const chooseForNewSessions = async (accountId: string) => {
		await globalThis.lazify.setActiveAgentAccount(accountId);
		setActiveId(accountId);
	};

	return { accounts, activeId, details, usage, reloadUsage: loadUsage, rename, remove, chooseForNewSessions };
}
