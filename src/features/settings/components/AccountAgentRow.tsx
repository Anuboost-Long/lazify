import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { formatTokens } from "@/features/agents/components/usage/usage-format";
import { formatResetMoment, windowLabel } from "@/features/agents/components/usage/UsageRows";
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

const lastActive = (iso: string | null) =>
	iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : null;

export function AccountAgentRow({ agent, usageReady }: Readonly<{ agent: AccountAgent; usageReady: boolean }>) {
	const { t } = useTranslation();
	const { usage } = agent;
	const windows =
		usage?.rateLimit?.windows.filter((window) => !window.resetsAt || Date.parse(window.resetsAt) > Date.now()) ?? [];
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
				<span className="w-16 shrink-0 font-semibold text-text">{agent.label}</span>
				<span
					title={agent.email ?? undefined}
					className={clsx("min-w-0 truncate", agent.email ? "text-text" : "text-muted")}
				>
					{agent.email ?? t(translation.Agents.AccountNotSignedIn)}
				</span>
				{agent.plan ? (
					<span title={agent.plan} className="ml-auto max-w-1/3 truncate text-xs capitalize text-muted">
						{agent.plan}
					</span>
				) : null}
			</p>

			{usageReady ? (
				<dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs @lg:grid-cols-[1fr_1fr_1fr_1.6fr]">
					{stats.map((stat) => (
						<div key={stat.label} className="flex min-w-0 flex-col gap-0.5">
							<dt className="text-muted">{t(stat.label)}</dt>
							<dd
								className={clsx(
									"tabular-nums",
									stat.value === "0" || stat.value === t(translation.Agents.AccountNoActivity)
										? "text-muted"
										: "text-text",
								)}
							>
								{stat.value}
							</dd>
						</div>
					))}
				</dl>
			) : null}

			{windows.map((window) => {
				const used = Math.min(Math.max(Math.round(window.usedPercent), 0), 100);
				return (
					<div
						key={`${window.kind}-${window.windowMinutes}`}
						className="flex flex-wrap items-center gap-3 text-xs text-muted"
					>
						<span className="w-8 shrink-0 tabular-nums">{windowLabel(window)}</span>
						<div
							role="progressbar"
							aria-label={t(translation.Agents.AccountLimitUsed, { percent: used })}
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={used}
							className="h-px min-w-12 flex-1 bg-border"
						>
							<div className={clsx("h-px", used >= 90 ? "bg-error" : "bg-accent")} style={{ width: `${used}%` }} />
						</div>
						<span className="shrink-0 tabular-nums text-text">
							{100 - used}% {t(translation.Agents.Left)}
						</span>
						{window.resetsAt ? (
							<span className="ml-auto text-right">
								{t(translation.Agents.ResetsAt)} {formatResetMoment(window.resetsAt)}
							</span>
						) : null}
					</div>
				);
			})}
		</div>
	);
}
