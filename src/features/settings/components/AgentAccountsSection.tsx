import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { DEFAULT_ACCOUNT_ID } from "@/shared/lib/agents/accounts-store";
import { LabelButton } from "@/shared/ui/LabelButton";

import { useAgentAccounts } from "../hooks/use-agent-accounts";
import type { AccountAgent } from "./AccountAgentRow";
import { AccountCard } from "./AccountCard";
import { SectionLabel } from "./SectionLabel";

const AGENT_LABEL: Record<string, string> = { claude: "Claude", codex: "Codex" };

export function AgentAccountsSection() {
	const { t } = useTranslation();
	const { accounts, activeId, details, usage, reloadUsage, rename, remove, chooseForNewSessions } = useAgentAccounts();

	const rows = [{ id: DEFAULT_ACCOUNT_ID, label: t(translation.Agents.AccountDefault) }, ...accounts];
	const agentsOf = (accountId: string): AccountAgent[] =>
		details
			.filter((detail) => detail.accountId === accountId)
			.map((detail) => ({
				agentId: detail.agentId,
				label: AGENT_LABEL[detail.agentId] ?? detail.agentId,
				email: detail.email,
				plan: detail.plan,
				folder: detail.folder,
				usage:
					usage.status === "ready"
						? (usage.report.agents.find(
								(agent) => agent.agentId === detail.agentId && (agent.accountId ?? DEFAULT_ACCOUNT_ID) === accountId,
							) ?? null)
						: null,
			}));

	return (
		<div className="flex flex-col gap-4">
			<SectionLabel>{t(translation.Settings.Accounts)}</SectionLabel>

			{usage.status === "loading" ? (
				<p className="text-xs text-muted">{t(translation.Agents.AccountUsageLoading)}</p>
			) : null}
			{usage.status === "failed" ? (
				<p role="alert" className="flex items-center gap-3 text-xs text-error">
					{t(translation.Agents.AccountUsageFailed)}
					<LabelButton label={translation.GlobalTerm.Retry} onClick={() => void reloadUsage()} />
				</p>
			) : null}

			<div className="divide-y divide-border border-y border-border">
				{rows.map((row) => (
					<AccountCard
						key={row.id}
						id={row.id}
						label={row.label}
						inUse={row.id === activeId}
						otherLabels={rows.filter((other) => other.id !== row.id).map((other) => other.label)}
						agents={agentsOf(row.id)}
						usageReady={usage.status === "ready"}
						onUse={() => void chooseForNewSessions(row.id)}
						onRename={(label) => rename(row.id, label)}
						onRemove={() => remove(row.id)}
					/>
				))}
			</div>
		</div>
	);
}
