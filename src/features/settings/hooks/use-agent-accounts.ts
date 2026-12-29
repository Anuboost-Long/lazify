import { useCallback, useEffect, useRef, useState } from "react";

import { errorMessage } from "@/platform/error-message";
import { DEFAULT_ACCOUNT_ID, type AgentAccount } from "@/shared/lib/agents/accounts-store";
import type { AgentUsageReport } from "@/shared/types/lazify";

export type AccountDetails = Awaited<ReturnType<typeof globalThis.lazify.listAccountDetails>>;
type Problem = { kind: "save" | "read"; reason: string };
type Usage = { status: "loading" } | { status: "failed" } | { status: "ready"; report: AgentUsageReport };

export function useAgentAccounts() {
	const [accounts, setAccounts] = useState<AgentAccount[]>([]);
	const [activeId, setActiveId] = useState(DEFAULT_ACCOUNT_ID);
	const [details, setDetails] = useState<AccountDetails>([]);
	const [usage, setUsage] = useState<Usage>({ status: "loading" });
	const [problem, setProblem] = useState<Problem | null>(null);
	const latestLoad = useRef(0);

	const loadAccounts = useCallback(async () => {
		latestLoad.current += 1;
		const load = latestLoad.current;
		const stored = await globalThis.lazify.listAgentAccounts();
		if (load !== latestLoad.current) return;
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
		void globalThis.lazify
			.listAccountDetails()
			.then(setDetails)
			.catch((error: unknown) => setProblem({ kind: "read", reason: errorMessage(error) }));
	}, [loadAccounts, loadUsage]);

	const rename = async (accountId: string, label: string) => {
		await globalThis.lazify.renameAgentAccount(accountId, label);
		await loadAccounts();
	};

	const save = async (change: () => Promise<void>) => {
		setProblem(null);
		try {
			await change();
			await loadAccounts();
		} catch (error) {
			setProblem({ kind: "save", reason: errorMessage(error) });
		}
	};

	const remove = (accountId: string) => save(() => globalThis.lazify.removeAgentAccount(accountId));

	const chooseForNewSessions = (accountId: string) => save(() => globalThis.lazify.setActiveAgentAccount(accountId));

	return { accounts, activeId, details, usage, problem, reloadUsage: loadUsage, rename, remove, chooseForNewSessions };
}
