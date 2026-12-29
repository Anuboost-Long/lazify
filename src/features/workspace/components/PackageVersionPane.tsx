import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { PackageMatch, VersionMatchReport } from "@/shared/types/lazify";
import { BodyText, CardTitle, MonoText, SmallText, Typography } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { PaneHeader } from "./PaneHeader";

interface PackageVersionPaneProps {
	projectPath: string;
}

function ActionBadge({ action }: Readonly<{ action: PackageMatch["action"] }>) {
	const { t } = useTranslation();
	const styles = {
		keep: "bg-text/5 text-muted",
		update: "bg-accent/10 text-accent",
		downgrade: "bg-warning/10 text-warning",
	};
	const labels = {
		keep: translation.PackageDoctor.StatusOk,
		update: translation.PackageDoctor.StatusUpdate,
		downgrade: translation.PackageDoctor.StatusDowngrade,
	};
	return (
		<SmallText
			as="span"
			className={clsx("rounded-md px-1.5 py-0.5 text-xs font-medium max-w-[45%] wrap-anywhere", styles[action])}
		>
			{t(labels[action])}
		</SmallText>
	);
}

function CompatBadge({ status }: Readonly<{ status: PackageMatch["compatibility"] }>) {
	const { t } = useTranslation();
	if (status === "compatible") return null;
	const styles = {
		incompatible: "text-warning",
		unknown: "text-muted",
	};
	const labels = {
		incompatible: translation.PackageDoctor.StatusIncompatible,
		unknown: translation.PackageDoctor.StatusUnknown,
	};
	return (
		<SmallText as="span" className={clsx("text-xs", styles[status])}>
			{t(labels[status])}
		</SmallText>
	);
}

function SummaryPills({ report }: Readonly<{ report: VersionMatchReport }>) {
	const { t } = useTranslation();
	const needsFix = report.packages.filter((p) => p.action !== "keep").length;
	const compatible = report.packages.filter((p) => p.action === "keep").length;
	return (
		<div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-border px-3 py-2 text-xs">
			<SmallText as="span" className="text-muted">
				{t(translation.PackageDoctor.Checked, { count: report.packages.length })}
			</SmallText>
			{compatible > 0 && (
				<SmallText as="span" className="text-accent">
					{t(translation.PackageDoctor.Compatible, { count: compatible })}
				</SmallText>
			)}
			{needsFix > 0 && (
				<SmallText as="span" className="text-warning">
					{t(translation.PackageDoctor.NeedsFix, { count: needsFix })}
				</SmallText>
			)}
			{report.unresolved.length > 0 && (
				<SmallText as="span" className="text-muted">
					{t(translation.PackageDoctor.Unresolved, { count: report.unresolved.length })}
				</SmallText>
			)}
		</div>
	);
}

export function PackageVersionPane({ projectPath }: Readonly<PackageVersionPaneProps>) {
	const { t } = useTranslation();
	const [report, setReport] = useState<VersionMatchReport | null>(null);
	const [scanning, setScanning] = useState(false);
	const [fixing, setFixing] = useState(false);
	const [fixMessage, setFixMessage] = useState<string | null>(null);

	const runDoctor = async () => {
		setScanning(true);
		setFixMessage(null);
		try {
			const result = await globalThis.lazify.matchPackageVersions(projectPath);
			setReport(result);
		} catch (error) {
			setFixMessage(errorMessage(error));
		} finally {
			setScanning(false);
		}
	};

	const applyFix = async () => {
		setFixing(true);
		setFixMessage(null);
		try {
			const result = await globalThis.lazify.fixProjectPackageVersions(projectPath);
			setFixMessage(result.message);
			const refreshed = await globalThis.lazify.matchPackageVersions(projectPath);
			setReport(refreshed);
		} catch (error) {
			setFixMessage(errorMessage(error));
		} finally {
			setFixing(false);
		}
	};

	const needsFix = report ? report.installPlan.length > 0 : false;
	const allGood = report && !needsFix && report.unresolved.length === 0;

	return (
		<div className="m-2 overflow-hidden rounded-xl border border-border bg-soft/50">
			{/* Header */}
			<PaneHeader
				summary={
					report ? (
						<SmallText as="span" className="text-xs text-muted">
							{t(translation.PackageDoctor.AnchoredTo, {
								package: report.anchorPackage,
								version: report.anchorVersion,
							})}
						</SmallText>
					) : (
						!scanning && (
							<div className="min-w-0">
								<CardTitle className="text-sm">{t(translation.PackageDoctor.CheckCompat)}</CardTitle>
								<BodyText className="text-xs text-muted">{t(translation.PackageDoctor.EmptyDesc)}</BodyText>
							</div>
						)
					)
				}
			>
				<div className="flex flex-wrap items-center gap-2">
					{needsFix && !fixing && (
						<LabelButton label={translation.PackageDoctor.ApplyFix} variant="accent" onClick={() => void applyFix()} />
					)}
					<LabelButton
						label={scanning ? translation.PackageDoctor.Scanning : translation.PackageDoctor.RunDoctor}
						loading={scanning}
						disabled={scanning || fixing}
						onClick={() => void runDoctor()}
					/>
				</div>
			</PaneHeader>

			{/* Body */}
			<div className="wrap-anywhere">
				{/* Scanning */}
				{scanning && (
					<div className="flex items-center gap-3 px-3 py-3 text-sm text-muted">
						<UiIcon name="refresh-circle" className="size-4 motion-safe:animate-spin text-accent" />
						{t(translation.PackageDoctor.QueryingNpm)}
					</div>
				)}

				{/* Fixing */}
				{fixing && (
					<div className="flex items-center gap-3 px-3 py-3 text-sm text-muted">
						<UiIcon name="refresh-circle" className="size-4 motion-safe:animate-spin text-accent" />
						{t(translation.PackageDoctor.InstallingCompat)}
					</div>
				)}

				{/* Fix result message */}
				{fixMessage && !fixing && <div className="mb-3 px-3 py-2 text-sm text-text">{fixMessage}</div>}

				{/* Report */}
				{report && !scanning && !fixing && (
					<div className="space-y-3">
						{/* Summary pills */}
						<SummaryPills report={report} />

						{/* All good */}
						{allGood && (
							<div className="px-3 py-3">
								<div>
									<CardTitle className="text-accent">{t(translation.PackageDoctor.AllCompatible)}</CardTitle>
									<BodyText className="mt-1 text-xs text-muted">{t(translation.PackageDoctor.NoChanges)}</BodyText>
								</div>
							</div>
						)}

						{/* Package list */}
						{report.packages.length > 0 && (
							<div className="divide-y divide-border">
								{report.packages.map((pkg) => (
									<div key={pkg.name} className="min-h-12 px-3 py-2.5">
										<div className="flex items-start justify-between gap-3">
											<div className="min-w-0 flex-1">
												<div className="flex flex-wrap items-center gap-2">
													<MonoText title={pkg.name} className="truncate text-sm font-semibold text-text">
														{pkg.name}
													</MonoText>
													<CompatBadge status={pkg.compatibility} />
												</div>
												<div className="mt-1 flex flex-wrap items-center gap-2 wrap-anywhere text-xs text-muted">
													<Typography as="span" variant="caption" className="text-muted">
														Current:{" "}
														<MonoText as="span" className="text-xs text-text">
															{pkg.currentSpec}
														</MonoText>
													</Typography>
													{pkg.targetVersion && pkg.action !== "keep" && (
														<>
															<Typography as="span" variant="caption" className="text-muted">
																→
															</Typography>
															<Typography as="span" variant="caption" className="text-muted">
																Target:{" "}
																<MonoText as="span" className="text-xs font-semibold text-text">
																	{pkg.targetVersion}
																</MonoText>
															</Typography>
														</>
													)}
												</div>
												<BodyText className="mt-1.5 text-xs text-muted">{pkg.reason}</BodyText>
											</div>
											<ActionBadge action={pkg.action} />
										</div>
									</div>
								))}
							</div>
						)}

						{/* Unresolved */}
						{report.unresolved.length > 0 && (
							<div className="border-b border-border px-3 py-2">
								<SmallText as="span" className="text-muted">
									{t(translation.PackageDoctor.Unresolved, { count: report.unresolved.length })}
								</SmallText>
								<div className="mt-2 flex flex-wrap gap-2">
									{report.unresolved.map((name) => (
										<MonoText
											as="span"
											key={name}
											className="border-b border-border px-1 py-0.5 font-mono text-xs text-muted"
										>
											{name}
										</MonoText>
									))}
								</div>
							</div>
						)}

						{/* Install plan preview */}
						{report.installPlan.length > 0 && (
							<div className="border-t border-border px-3 py-2">
								<SmallText as="span" className="text-warning">
									{t(translation.PackageDoctor.InstallPlan, { count: report.installPlan.length })}
								</SmallText>
								<div className="mt-2 space-y-1">
									{report.installPlan.map((spec) => (
										<MonoText key={spec} className="text-xs text-muted">
											{spec}
										</MonoText>
									))}
								</div>
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
