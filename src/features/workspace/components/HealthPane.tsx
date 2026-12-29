import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { AuditSeverity, NpmAuditResult, NpmOutdatedResult } from "@/shared/types/lazify";
import { BodyText, SmallText } from "@/shared/typography";
import { CopyButton } from "@/shared/ui/CopyButton";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { TabBar, TabPanel } from "@/shared/ui/tabs/TabBar";
import type { TabItem } from "@/shared/ui/tabs/TabBar";

import { buildAuditMarkdown, buildUpgradeMarkdown, groupByFix } from "./health/audit-markdown";
import { AuditFixGroup } from "./health/AuditFixGroup";
import { AuditSeveritySummary } from "./health/AuditSeveritySummary";
import { SCORE_LABEL, SCORE_STYLES, computeScore, isBehindRange } from "./health/health-score";
import { MajorAvailableList } from "./health/MajorAvailableList";
import { OutdatedRow } from "./health/OutdatedRow";
import { SectionEmpty } from "./health/SectionEmpty";
import { PaneHeader } from "./PaneHeader";

interface HealthPaneProps {
	projectPath: string;
}

type HealthTab = "outdated" | "audit";

interface SectionLoading {
	outdated: boolean;
	audit: boolean;
}

/** The outdated tab's badge: nothing until the check has run, then a count. */
function OutdatedPill({ checked, count }: Readonly<{ checked: boolean; count: number }>) {
	const { t } = useTranslation();

	if (!checked) return null;

	if (count === 0) {
		return (
			<SmallText as="span" className="text-xs font-semibold text-muted">
				{t(translation.HealthPane.OutdatedNone)}
			</SmallText>
		);
	}

	return (
		<SmallText as="span" className="text-xs font-semibold text-warning">
			{t(count === 1 ? translation.HealthPane.OutdatedCountOne : translation.HealthPane.OutdatedCountOther, { count })}
		</SmallText>
	);
}

/** The audit tab's badge, red only when something critical is in the list. */
function AuditPill({
	checked,
	count,
	criticalCount,
}: Readonly<{ checked: boolean; count: number; criticalCount: number }>) {
	const { t } = useTranslation();

	if (!checked) return null;

	if (count === 0) {
		return (
			<SmallText as="span" className="text-xs font-semibold text-muted">
				{t(translation.HealthPane.AuditClean)}
			</SmallText>
		);
	}

	return (
		<SmallText as="span" className={clsx("text-xs font-semibold", criticalCount > 0 ? "text-error" : "text-warning")}>
			{t(count === 1 ? translation.HealthPane.AuditCountOne : translation.HealthPane.AuditCountOther, {
				count,
			})}
		</SmallText>
	);
}

type AuditVulnerability = NpmAuditResult["vulnerabilities"][string];

/** The audit tab's body: still running, nothing found, or the findings. */
function AuditFindings({
	checked,
	vulns,
	counts,
	groups,
}: Readonly<{
	checked: boolean;
	vulns: AuditVulnerability[];
	counts: NpmAuditResult["metadata"]["vulnerabilities"] | undefined;
	groups: ReturnType<typeof groupByFix>;
}>) {
	const { t } = useTranslation();

	if (!checked) return <SectionEmpty message={t(translation.HealthPane.Loading)} />;
	if (vulns.length === 0) return <SectionEmpty message={t(translation.HealthPane.AuditClean)} />;

	return (
		<>
			{/* Same affordance as the package list: hand the findings to
          an agent instead of retyping them. */}
			<div className="flex flex-wrap items-center gap-2 px-3">
				{counts && <AuditSeveritySummary counts={counts} />}
				<CopyButton
					className="ml-auto"
					value={() => buildAuditMarkdown(vulns, counts)}
					label={t(translation.HealthPane.CopyForAgent)}
					copiedLabel={t(translation.HealthPane.CopiedForAgent)}
				/>
			</div>
			<div className="grid grid-cols-1 divide-y divide-border">
				{groups.map((group) => (
					<AuditFixGroup key={group.target} target={group.target} vulns={group.list} />
				))}
			</div>
		</>
	);
}

export function HealthPane({ projectPath }: Readonly<HealthPaneProps>) {
	const { t } = useTranslation();

	const [outdated, setOutdated] = useState<NpmOutdatedResult | null>(null);
	const [audit, setAudit] = useState<NpmAuditResult | null>(null);

	const [failures, setFailures] = useState<Partial<Record<HealthTab, string>>>({});

	const [loading, setLoading] = useState<SectionLoading>({ outdated: false, audit: false });
	const [activeTab, setActiveTab] = useState<HealthTab>("outdated");
	const [lastChecked, setLastChecked] = useState<Date | null>(null);

	const runChecks = useCallback(async () => {
		setLoading({ outdated: true, audit: true });
		setFailures({});

		await Promise.all([
			globalThis.lazify
				.getNpmOutdated(projectPath)
				.then((r) => {
					setOutdated(r);
					setLoading((p) => ({ ...p, outdated: false }));
				})
				.catch((error: unknown) => {
					setOutdated(null);
					setFailures((p) => ({ ...p, outdated: errorMessage(error) }));
					setLoading((p) => ({ ...p, outdated: false }));
				}),

			globalThis.lazify
				.getNpmAudit(projectPath)
				.then((r) => {
					setAudit(r);
					setLoading((p) => ({ ...p, audit: false }));
				})
				.catch((error: unknown) => {
					setAudit(null);
					setFailures((p) => ({ ...p, audit: errorMessage(error) }));
					setLoading((p) => ({ ...p, audit: false }));
				}),
		]);

		setLastChecked(new Date());
	}, [projectPath]);

	useEffect(() => {
		void runChecks();
	}, [runChecks]);

	const anyLoading = loading.outdated || loading.audit;
	const outdatedError = failures.outdated ?? outdated?.error;
	const auditError = failures.audit ?? audit?.error;
	const outdatedChecked = outdated !== null && !outdatedError;
	const auditChecked = audit !== null && !auditError;

	// Derived counts — guard against unexpected npm v6 / error response shapes
	const outdatedPackages = outdated ? Object.entries(outdated.packages ?? {}) : [];
	const behind = outdatedPackages.filter(([, info]) => isBehindRange(info));
	const majorOnly = outdatedPackages.filter(([, info]) => !isBehindRange(info));
	const score = computeScore(behind.length, audit, outdatedChecked && auditChecked);
	const auditVulns = audit
		? Object.values(audit.vulnerabilities ?? {}).sort((a, b) => {
				const order: AuditSeverity[] = ["critical", "high", "moderate", "low", "info"];
				return order.indexOf(a.severity) - order.indexOf(b.severity);
			})
		: [];
	const auditCounts = audit?.metadata?.vulnerabilities;
	const auditGroups = groupByFix(auditVulns);

	const outdatedPill = <OutdatedPill checked={outdatedChecked} count={behind.length} />;

	const auditPill = (
		<AuditPill checked={auditChecked} count={auditVulns.length} criticalCount={auditCounts?.critical ?? 0} />
	);

	/** The open section's detail. */
	const renderPanel = () => {
		switch (activeTab) {
			case "outdated":
				return (
					<>
						{outdatedChecked && (
							<div className="space-y-3">
								{behind.length === 0 ? (
									<SectionEmpty message={t(translation.HealthPane.OutdatedNone)} />
								) : (
									<>
										<div className="flex items-center justify-end px-3">
											<CopyButton
												value={() => buildUpgradeMarkdown(behind)}
												label={t(translation.HealthPane.CopyForAgent)}
												copiedLabel={t(translation.HealthPane.CopiedForAgent)}
											/>
										</div>
										<div className="grid grid-cols-1 divide-y divide-border">
											{behind.map(([name, info]) => (
												<OutdatedRow key={name} name={name} info={info} />
											))}
										</div>
									</>
								)}

								{majorOnly.length > 0 && <MajorAvailableList packages={majorOnly} />}
							</div>
						)}
						{!outdated && !outdatedError && <SectionEmpty message={t(translation.HealthPane.Loading)} />}
						{outdatedError && <BodyText className="mt-2 px-3 text-xs text-error">{outdatedError}</BodyText>}
					</>
				);

			case "audit":
				return (
					<div className="space-y-3">
						{!auditError && (
							<AuditFindings checked={auditChecked} vulns={auditVulns} counts={auditCounts} groups={auditGroups} />
						)}
						{auditError && <BodyText className="mt-1 px-3 text-xs text-error">{auditError}</BodyText>}
					</div>
				);
		}
	};

	const spinner = <UiIcon name="refresh-circle" className="h-3 w-3 motion-safe:animate-spin text-accent" />;

	const tabs: TabItem<HealthTab>[] = [
		{
			key: "outdated",
			label: t(translation.HealthPane.OutdatedTitle),
			icon: "package",
			badge: loading.outdated ? spinner : outdatedPill,
		},
		{
			key: "audit",
			label: t(translation.HealthPane.AuditTitle),
			icon: "warning-triangle",
			badge: loading.audit ? spinner : auditPill,
		},
	];

	return (
		<div className="m-2 overflow-hidden rounded-xl border border-border bg-soft/50">
			{/* ── Pane header ── */}
			<PaneHeader
				summary={
					<>
						<span className={clsx("rounded-md px-1.5 py-0.5 text-xs font-medium", SCORE_STYLES[score])}>
							{t(SCORE_LABEL[score])}
						</span>
						<SmallText as="span" className="text-xs text-muted">
							{anyLoading
								? t(translation.HealthPane.Loading)
								: lastChecked &&
									`${t(translation.HealthPane.LastChecked)} ${lastChecked.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`}
						</SmallText>
					</>
				}
			>
				<IconButton
					icon="refresh-circle"
					iconClassName={anyLoading ? "motion-safe:animate-spin text-accent" : undefined}
					disabled={anyLoading}
					onClick={() => void runChecks()}
					aria-label={t(translation.HealthPane.Refresh)}
				/>
			</PaneHeader>

			{/* ── Body ── */}
			<div className="space-y-2">
				{/* One section at a time. Each tab carries its own status pill, so
            nothing is hidden by switching — only the detail is. */}
				<TabBar tabs={tabs} value={activeTab} onChange={setActiveTab} className="mx-3 mt-3" />

				<TabPanel activeKey={activeTab} className="pt-1">
					{renderPanel()}
				</TabPanel>
			</div>
		</div>
	);
}
