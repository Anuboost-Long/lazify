import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { formatTokens } from "@/features/agents/components/usage/usage-format";
import { translation } from "@/i18n/translation";
import type { AgentUsageSummary } from "@/shared/types/lazify";

export interface AccountAgent {
	agentId: string;
	label: string;
	email: string | null;
	plan: string | null;
	folder: string;
	usage: AgentUsageSummary | null;
}

const lastActive = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : null);

export function AccountAgentRow({ agent, usageReady }: Readonly<{ agent: AccountAgent; usageReady: boolean }>) {
	const { t } = useTranslation();
	const { usage } = agent;
	const limit = usage?.rateLimit ?? null;
	const percent = limit ? Math.round(limit.usedPercent) : 0;
	const stats = [
		{ label: translation.Agents.AccountToday, value: formatTokens(usage?.today.total ?? 0) },
		{ label: translation.Agents.AccountWeek, value: formatTokens(usage?.week.total ?? 0) },
		{ label: translation.Agents.AccountAllTime, value: formatTokens(usage?.allTime.total ?? 0) },
		{
			label: translation.Agents.AccountLastActive,
			value: lastActive(usage?.lastActivity ?? null) ?? t(translation.Agents.AccountNoActivity),
		},
	];

	return (
		<div className="flex flex-col gap-2 py-3">
			<p className="flex min-w-0 items-baseline gap-3 text-sm">
				<span className="w-14 shrink-0 text-muted">{agent.label}</span>
				<span className={clsx("min-w-0 truncate", agent.email ? "text-text" : "text-muted")}>
					{agent.email ?? t(translation.Agents.AccountNotSignedIn)}
				</span>
				{agent.plan ? <span className="shrink-0 text-xs capitalize text-muted">{agent.plan}</span> : null}
			</p>

			{usageReady ? (
				<dl className="grid grid-cols-2 gap-x-6 gap-y-1 pl-17 text-xs sm:grid-cols-4">
					{stats.map((stat) => (
						<div key={stat.label} className="flex items-baseline gap-2">
							<dt className="text-muted">{t(stat.label)}</dt>
							<dd className="tabular-nums text-text">{stat.value}</dd>
						</div>
					))}
				</dl>
			) : null}

			{limit ? (
				<div className="flex items-center gap-3 pl-17 text-xs text-muted">
					<div
						role="progressbar"
						aria-label={t(translation.Agents.AccountLimitUsed, { percent })}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={percent}
						className="h-px flex-1 bg-border"
					>
						<div
							className={clsx("h-px", percent >= 90 ? "bg-error" : "bg-accent")}
							style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }}
						/>
					</div>
					<span className="tabular-nums">{t(translation.Agents.AccountLimitUsed, { percent })}</span>
				</div>
			) : null}
		</div>
	);
}
