import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { BodyText, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";
import { ConfirmModal } from "@/shared/ui/modal/ConfirmModal";

import { useAppUpdate } from "../hooks/use-app-update";
import { SectionLabel } from "./SectionLabel";
import { SETTINGS_ACTION, SETTINGS_PANEL, SETTINGS_ROW } from "./settings-layout";

const UNSUPPORTED_MESSAGES = {
	development: translation.Settings.UpdateUnsupported,
	// A .deb or .rpm is not a broken updater — it is one owned by apt.
	"package-manager": translation.Settings.UpdateUnsupportedPackageManager,
	"read-only": translation.Settings.UpdateReadOnly,
	"not-configured": translation.Settings.UpdateNotConfigured,
};

export function UpdateSection() {
	const { t } = useTranslation();
	const { state, installing, check, download, install } = useAppUpdate();
	const [confirmInstall, setConfirmInstall] = useState(false);

	const busy = state.status === "checking" || state.status === "downloading";
	const sizeUnknown = state.status === "downloading" && state.total <= 0 && state.transferred > 0;
	const percent = state.status === "downloading" ? Math.round(state.percent) : 0;

	const message = () => {
		switch (state.status) {
			case "checking":
				return t(translation.Settings.UpdateChecking);
			case "current":
				return t(translation.Settings.UpdateCurrent, { version: state.version });
			case "available":
				return t(translation.Settings.UpdateAvailable, { version: state.version });
			case "downloading":
				return [t(translation.Settings.UpdateDownloading), sizeUnknown ? "" : `${percent}%`].join(" ").trim();
			case "downloaded":
				return t(translation.Settings.UpdateDownloaded, { version: state.version });
			case "error":
				return `${t(translation.Settings.UpdateError)} — ${state.message}`;
			case "unsupported":
				return t(UNSUPPORTED_MESSAGES[state.reason ?? "development"]);
			default:
				return t(translation.Settings.UpdateIdle);
		}
	};

	const action = () => {
		if (state.status === "downloaded") {
			return (
				<LabelButton
					className={SETTINGS_ACTION}
					onClick={() => setConfirmInstall(true)}
					label={translation.Settings.UpdateRestart}
					icon="refresh-circle"
					loading={installing}
					variant="accent"
				/>
			);
		}

		if (state.status === "available") {
			return (
				<LabelButton
					className={SETTINGS_ACTION}
					onClick={download}
					label={translation.Settings.UpdateDownload}
					icon="download"
				/>
			);
		}

		return (
			<LabelButton
				className={SETTINGS_ACTION}
				onClick={check}
				label={translation.Settings.UpdateCheck}
				disabled={busy || state.status === "unsupported"}
				icon="refresh-circle"
				loading={busy}
			/>
		);
	};

	return (
		<>
			<div>
				<SectionLabel>{t(translation.Settings.Updates)}</SectionLabel>

				<div className={SETTINGS_PANEL}>
					<div className={SETTINGS_ROW}>
						<div className="min-w-0 flex-[1_1_12rem]">
							<BodyText className={clsx("font-semibold", state.status === "error" && "text-error!")}>
								{message()}
							</BodyText>
							{state.status === "downloading" ? (
								<SmallText className="mt-0.5 leading-5">
									{formatBytes(state.transferred)}
									{sizeUnknown ? "" : ` / ${formatBytes(state.total)}`}
								</SmallText>
							) : null}
						</div>

						<div className="flex flex-wrap items-center gap-2">
							{/* Installing restarts the app, so it never shares a click with
                  downloading — the user opts into each step separately. */}
							{action()}
						</div>
					</div>

					{state.status === "downloading" ? (
						<div className="mb-3 h-1.5 overflow-hidden bg-border">
							<div
								className="h-full bg-accent motion-safe:transition-[width] duration-200"
								style={{ width: `${percent}%` }}
							/>
						</div>
					) : null}
				</div>
			</div>

			<ConfirmModal
				open={confirmInstall}
				title={t(translation.Settings.UpdateInstallTitle)}
				description={t(translation.Settings.UpdateInstallDesc)}
				confirmLabel={t(translation.Settings.UpdateRestart)}
				destructive
				onConfirm={() => {
					setConfirmInstall(false);
					install();
				}}
				onCancel={() => setConfirmInstall(false)}
			/>
		</>
	);
}

function formatBytes(bytes: number): string {
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
