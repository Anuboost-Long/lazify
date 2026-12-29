import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { usageKey } from "@/shared/lib/agents/usage/key";
import type { AgentUsageReport, AgentUsageSummary } from "@/shared/types/lazify";
import { MonoText, SectionTitle, SmallText } from "@/shared/typography";
import { SelectInput } from "@/shared/ui/form/SelectInput";
import { IconButton } from "@/shared/ui/IconButton";

import { AgentGlyph } from "../AgentGlyph";
import { railPanelShell, type RailPanelVariant } from "../rail-panel-shell";
import { LegacyUsage } from "./LegacyUsage";
import { formatTokens } from "./usage-format";
import { BlockRow, LimitBar, ModelRows, Sparkline, Stat, UsageHistoryChart } from "./UsageRows";
import { useUsageProfile } from "./use-usage-profile";

interface AgentUsagePanelProps {
	report: AgentUsageReport | null;
	loading: boolean;
	onRefresh: () => void;
	onSetBudget: (agentId: string, weeklyTokens: number) => void;
	onClose: () => void;

	variant?: RailPanelVariant;
}

export function AgentUsagePanel({
	report,
	loading,
	onRefresh,
	onSetBudget,
	onClose,
	variant = "rail",
}: Readonly<AgentUsagePanelProps>) {
	const { t } = useTranslation();
	const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null);
	const { profiles, profileId, providers, select, pending } = useUsageProfile(
		report,
		t(translation.Agents.AccountDefault),
	);
	const selectedRows = report?.agents.filter((row) => (row.accountId ?? "default") === profileId) ?? [];
	const expandedAgent = providers.find((agent) => usageKey(agent) === expandedAgentId) ?? null;

	// Advance countdowns and remove expired readings without polling provider APIs.
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		if (!report) return;
		const resets = report.agents.flatMap(({ rateLimit, sessionWindow }) => [
			sessionWindow?.resetsAt,
			...(rateLimit?.windows.map((window) => window.resetsAt) ?? []),
		]);
		const current = Date.now();
		const next = Math.min(
			current + 60_000,
			...resets.map((value) => Date.parse(value ?? "")).filter((ms) => ms > current),
		);
		const timer = setTimeout(() => setNow(Date.now()), next - current);
		return () => clearTimeout(timer);
	}, [report, now]);

	return (
		<aside className={railPanelShell(variant)}>
			<header
				className={
					variant === "modal"
						? "flex min-h-14 items-center gap-3 border-b border-border px-4"
						: "flex items-center gap-1 border-b border-border px-2 py-1.5"
				}
			>
				{expandedAgent ? (
					<IconButton
						icon="arrow-left"
						aria-label={t(translation.GlobalTerm.Back)}
						onClick={() => setExpandedAgentId(null)}
						className="text-text"
					/>
				) : null}

				<div className={variant === "modal" ? "min-w-0 flex-1" : "min-w-0"}>
					{variant === "modal" ? (
						<SectionTitle as="span" className="text-sm! block leading-khmer truncate">
							{expandedAgent?.label ?? t(translation.Agents.Usage)}
						</SectionTitle>
					) : (
						<SmallText as="span" className="text-text! block truncate">
							{expandedAgent?.label ?? t(translation.Agents.Usage)}
						</SmallText>
					)}
				</div>

				{report?.generatedAt && (
					<time
						dateTime={report.generatedAt}
						title={new Date(report.generatedAt).toLocaleString()}
						className="shrink-0 text-xs tabular-nums text-muted"
					>
						{new Date(report.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
					</time>
				)}
				<div className="ml-auto flex items-center">
					<IconButton
						icon="refresh-circle"
						aria-label={t(translation.GlobalTerm.Refresh)}
						onClick={onRefresh}
						iconClassName={loading ? "animate-spin" : undefined}
						className="text-text"
					/>
					<IconButton
						icon="xmark"
						aria-label={t(translation.GlobalTerm.Close)}
						onClick={onClose}
						className="text-text"
					/>
				</div>
			</header>

			{!pending && profiles.length > 1 ? (
				<label className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-2 text-xs text-muted">
					{t(translation.Agents.Account)}
					<SelectInput
						aria-label={t(translation.Agents.Account)}
						size="sm"
						className="flex-1 sm:max-w-64"
						value={profileId}
						onChange={(id) => {
							select(id);
							setExpandedAgentId(null);
						}}
						options={profiles.map(({ id, label }) => ({ value: id, label }))}
					/>
				</label>
			) : null}

			<div key={profileId} className="min-h-0 flex-1 overflow-auto">
				{!pending &&
					selectedRows.map((row) =>
						row.uncertain || row.persistence ? (
							<p key={usageKey(row)} className="px-4 py-2 text-xs text-warning">
								{row.label} · {row.uncertain && t(translation.Agents.UsageUncertain)}{" "}
								{row.persistence &&
									t(
										row.persistence === "recovery"
											? translation.Agents.UsageRecovery
											: translation.Agents.UsageVolatile,
									)}
							</p>
						) : null,
					)}
				{report === null || pending ? (
					<SmallText className={variant === "modal" ? "text-muted! block px-4 py-6" : "text-muted! px-1 py-2"}>
						{t(translation.GlobalTerm.Loading)}
					</SmallText>
				) : !providers.length ? (
					<SmallText className="text-muted! block px-4 py-6">{t(translation.Agents.NoUsageData)}</SmallText>
				) : expandedAgent ? (
					<UsageHistory
						agent={expandedAgent}
						onSetBudget={(weeklyTokens) => onSetBudget(usageKey(expandedAgent), weeklyTokens)}
					/>
				) : (
					<div className="divide-y divide-border">
						{providers.map((agent) => (
							<UsageAgent
								key={usageKey(agent)}
								variant={variant}
								agent={agent}
								onExpand={() => setExpandedAgentId(usageKey(agent))}
								onSetBudget={(weeklyTokens) => onSetBudget(usageKey(agent), weeklyTokens)}
							/>
						))}
					</div>
				)}
				{!pending && !expandedAgent && report?.legacyOnly && profileId ? (
					<LegacyUsage
						history={report.legacyOnly}
						profileId={profileId}
						profileLabel={profiles.find((profile) => profile.id === profileId)?.label ?? profileId}
					/>
				) : null}
			</div>
		</aside>
	);
}

function UsageAgent({
	variant,
	agent,
	onExpand,
	onSetBudget,
}: Readonly<{
	variant: RailPanelVariant;
	agent: AgentUsageSummary;
	onExpand: () => void;
	onSetBudget: (weeklyTokens: number) => void;
}>) {
	const { t } = useTranslation();

	const rail = variant === "rail";
	return (
		<section className={rail ? "space-y-2 px-3 py-3" : "grid gap-3 px-4 py-4 sm:grid-cols-[10rem_minmax(0,1fr)]"}>
			<div className="min-w-0">
				<button
					type="button"
					onClick={onExpand}
					title={agent.label}
					className="flex w-full items-center gap-2 text-left font-medium hover:underline pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-accent"
				>
					<AgentGlyph agentId={agent.agentId} className="h-4 w-4 shrink-0" />
					<SmallText as="span" title={agent.label} className="text-text! truncate">
						{agent.label}
					</SmallText>
				</button>
				<MonoText as="span" className="text-muted! mt-1 block text-[11px]">
					{agent.hasData
						? `${formatTokens(agent.allTime.total)} ${t(translation.Agents.Tokens)} · ${t(translation.Agents.AllTime)}`
						: t(translation.Agents.NoUsageData)}
				</MonoText>
				{!rail && agent.history.length > 0 ? (
					<div className="mt-3">
						<Sparkline history={agent.history} onExpand={onExpand} />
					</div>
				) : null}
			</div>
			<div className="min-w-0 space-y-3">
				{rail ? <Sparkline history={agent.history} onExpand={onExpand} /> : null}
				<UsageStatistics agent={agent} compact={rail} onSetBudget={onSetBudget} />
			</div>
		</section>
	);
}

function UsageStatistics({
	agent,
	compact = false,
	onSetBudget,
}: Readonly<{
	agent: AgentUsageSummary;
	compact?: boolean;
	onSetBudget: (weeklyTokens: number) => void;
}>) {
	const { t } = useTranslation();
	const work = agent.allTime.input + agent.allTime.output + agent.allTime.cacheWrite;
	const breakdown = work + agent.allTime.cacheRead > 0;
	return (
		<>
			{agent.hasData ? (
				<div
					className={
						compact
							? "grid grid-cols-3 border-y border-border"
							: "grid grid-cols-3 border-y border-border sm:grid-cols-5"
					}
				>
					<Stat label={t(translation.Agents.SessionTokens)} value={agent.session.total} />
					<Stat label={t(translation.Agents.Today)} value={agent.today.total} />
					<Stat label={t(translation.Agents.Week)} value={agent.week.total} />
					{breakdown ? (
						<>
							<Stat label={t(translation.Agents.WorkTokens)} value={work} period={t(translation.Agents.AllTime)} />
							<Stat
								label={t(translation.Agents.CacheReads)}
								value={agent.allTime.cacheRead}
								period={t(translation.Agents.AllTime)}
							/>
						</>
					) : null}
				</div>
			) : null}
			{agent.models ? <ModelRows models={agent.models} /> : null}
			<BlockRow agent={agent} />
			<LimitBar agent={agent} onSetBudget={onSetBudget} />
		</>
	);
}

function UsageHistory({
	agent,
	onSetBudget,
}: Readonly<{
	agent: AgentUsageSummary;
	onSetBudget: (weeklyTokens: number) => void;
}>) {
	const { t } = useTranslation();

	return (
		<section className="space-y-5 px-4 py-5">
			<div className="flex items-center gap-2">
				<AgentGlyph agentId={agent.agentId} className="h-4 w-4 shrink-0" />
				<SmallText as="span" title={agent.label} className="text-text! truncate">
					{agent.label}
				</SmallText>
				<MonoText as="span" className="text-muted! ml-auto shrink-0 text-[11px]">
					{`${formatTokens(agent.allTime.total)} ${t(translation.Agents.AllTime)}`}
				</MonoText>
			</div>

			{agent.history.length ? <UsageHistoryChart history={agent.history} /> : null}
			<UsageStatistics agent={agent} onSetBudget={onSetBudget} />
		</section>
	);
}
