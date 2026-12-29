import clsx from "clsx";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { isInstalling } from "@/shared/hooks/use-extensions";
import type { ExtensionState, InstallJob } from "@/shared/lib/extensions";
import { BodyText, CaptionText, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

import { ExtensionInstallProgress } from "./ExtensionInstallProgress";
import { SettingLabelId } from "./SettingRow";
import { SETTINGS_ACTION } from "./settings-layout";
import { ToggleSwitch } from "./ToggleSwitch";

interface ExtensionCardProps {
	extension: ExtensionState;
	busy: boolean;
	/** The install running or last finished for this extension, if any. */
	job?: InstallJob;
	onInstall: () => void;
	onRemove: () => void;
	onToggle: (enabled: boolean) => void;
}

function statusLabel({ status, installed, unreachable, requirement }: ExtensionState): string {
	if (unreachable && !installed) return translation.Extensions.Unreachable;
	if (!requirement.satisfied) return translation.Extensions.Blocked;

	switch (status) {
		case "update-available":
			return translation.Extensions.UpdateAvailable;
		case "installed":
			return installed?.enabled ? translation.Extensions.Active : translation.Extensions.Disabled;
		default:
			return translation.Extensions.NotInstalled;
	}
}

/** Availability at a glance: amber for anything the user has to act on. */
function StatusDot({ extension, active }: Readonly<{ extension: ExtensionState; active: boolean }>) {
	const { requirement, status } = extension;

	return (
		<span
			aria-hidden
			className={clsx(
				"h-1.5 w-1.5 shrink-0 rounded-full",
				!requirement.satisfied && "bg-warning",
				requirement.satisfied && status === "update-available" && "bg-accent",
				requirement.satisfied && status === "installed" && (active ? "bg-accent" : "bg-border"),
				requirement.satisfied && status === "not-installed" && "bg-border",
			)}
		/>
	);
}

/** What the runtime is missing, and where to go about it. */
function RequirementNotice({
	requirement,
	blocked,
}: Readonly<{ requirement: ExtensionState["requirement"]; blocked: boolean }>) {
	const { t } = useTranslation();

	if (!requirement.label) return null;

	return (
		<div className="mt-1.5 flex flex-wrap items-center gap-2">
			<CaptionText className="text-warning!">{t(requirement.label)}</CaptionText>
			{requirement.helpUrl ? (
				<button
					type="button"
					onClick={() => void globalThis.lazify.openExternalUrl(requirement.helpUrl as string)}
					className="text-xs text-accent transition-colors hover:text-accent-hover"
				>
					{t(translation.Extensions.HowToFix)}
				</button>
			) : null}
			{blocked ? <CaptionText tone="muted">{t(translation.Extensions.RecheckHint)}</CaptionText> : null}
		</div>
	);
}

/** The id, what is on disk, what is waiting, and under which licence. */
function VersionLine({ extension }: Readonly<{ extension: ExtensionState }>) {
	const { entry, installed, latest, status } = extension;

	return (
		<CaptionText tone="muted" className="mt-1 block font-mono">
			{entry.id}
			{installed ? ` · v${installed.version}` : ""}
			{status === "update-available" && latest ? ` → v${latest.version}` : ""}
			{latest?.license ? ` · ${latest.license}` : ""}
		</CaptionText>
	);
}

function actionLabel(working: boolean, removable: boolean, status: ExtensionState["status"]): string {
	if (working) return translation.Extensions.Working;
	if (removable) return translation.Extensions.Remove;
	if (status === "update-available") return translation.Extensions.Update;

	return translation.Extensions.Install;
}

export function ExtensionCard({ extension, busy, job, onInstall, onRemove, onToggle }: Readonly<ExtensionCardProps>) {
	const { t } = useTranslation();
	const nameId = useId();
	const { entry, installed, requirement, status } = extension;
	const active = Boolean(installed?.enabled) && requirement.satisfied;
	const installing = isInstalling(job);

	/**
	 * Nothing is downloaded for an engine that could not run once it landed. The
	 * runtime is set up first, and `Check for updates` is what looks again.
	 */
	const blocked = !requirement.satisfied && !installed;

	/**
	 * An engine already on disk whose runtime has gone is offered removal rather
	 * than the update it cannot use — otherwise the only button on the card is
	 * one that does nothing.
	 */
	const removable = Boolean(installed) && (status === "installed" || !requirement.satisfied);

	return (
		<div className="py-3">
			<div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
				<div className="min-w-0 flex-[1_1_16rem]">
					<div className="flex flex-wrap items-center gap-2">
						<BodyText id={nameId} title={entry.displayName} className="min-w-0 max-w-full truncate font-semibold">
							{entry.displayName}
						</BodyText>
						<StatusDot extension={extension} active={active} />
						<CaptionText tone="muted">{t(statusLabel(extension))}</CaptionText>
					</div>

					<SmallText className="mt-0.5 leading-5">{entry.summary}</SmallText>

					<RequirementNotice requirement={requirement} blocked={blocked} />

					<VersionLine extension={extension} />
				</div>

				<div className="flex flex-wrap items-center gap-3">
					{installed && requirement.satisfied ? (
						<SettingLabelId.Provider value={nameId}>
							<ToggleSwitch enabled={active} disabled={installing || busy} onChange={onToggle} />
						</SettingLabelId.Provider>
					) : null}

					<LabelButton
						className={SETTINGS_ACTION}
						disabled={installing || busy || blocked}
						onClick={removable ? onRemove : onInstall}
						label={actionLabel(installing || busy, removable, status)}
						variant={removable ? "default" : "accent"}
					/>
				</div>
			</div>

			{installing ? <ExtensionInstallProgress job={job as InstallJob} /> : null}

			{job?.stage === "failed" && job.error ? (
				<CaptionText role="alert" tone="error" className="mt-2 block">
					{t(translation.Extensions.InstallFailed)} — {job.error}
				</CaptionText>
			) : null}
		</div>
	);
}
