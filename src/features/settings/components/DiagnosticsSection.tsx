import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { BodyText, MonoText, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

import { settingsLabels } from "./labels";
import { SectionLabel } from "./SectionLabel";
import { SETTINGS_ACTION, SETTINGS_PANEL, SETTINGS_ROW } from "./settings-layout";

type Paths = Awaited<ReturnType<typeof globalThis.lazify.getDiagnosticsPaths>>;

/** Where bug reports go. Change this and the button follows. */
const ISSUES_URL = "https://github.com/Anuboost-Long/lazify-dist/issues/new";

export function DiagnosticsSection() {
	const { t, i18n } = useTranslation();
	const copy = settingsLabels(i18n.language);
	const [paths, setPaths] = useState<Paths | null>(null);
	const [problem, setProblem] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		void globalThis.lazify
			.getDiagnosticsPaths()
			.then((result) => {
				if (!cancelled) setPaths(result);
			})
			.catch((error: unknown) => {
				if (!cancelled) setProblem(`${copy.readFailed} — ${errorMessage(error)}`);
			});

		return () => {
			cancelled = true;
		};
	}, []);

	const open = (work: Promise<void>) => {
		setProblem(null);
		void work.catch((error: unknown) => setProblem(`${copy.openFailed} — ${errorMessage(error)}`));
	};

	/**
	 * Opens a new issue with the build already filled in. Version, platform and
	 * arch are the first three questions any report needs answered, and asking
	 * the reporter for them is how you end up never getting them.
	 */
	const reportIssue = () => {
		const body = paths
			? ["", "", "---", `Lazify ${paths.appVersion} · ${paths.platform}/${paths.arch}`].join("\n")
			: "";

		open(globalThis.lazify.openExternalUrl(`${ISSUES_URL}?body=${encodeURIComponent(body)}`));
	};

	return (
		<div>
			<SectionLabel>{t(translation.Settings.Diagnostics)}</SectionLabel>

			<div className={SETTINGS_PANEL}>
				<div className={SETTINGS_ROW}>
					<div className="min-w-0 flex-[1_1_12rem]">
						<BodyText className="font-semibold">{t(translation.Settings.LogFile)}</BodyText>
						<MonoText title={paths?.logFile} className="mt-1 block truncate text-muted!">
							{paths?.logFile ?? "…"}
						</MonoText>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						<LabelButton
							className={SETTINGS_ACTION}
							onClick={() => {
								if (paths) open(globalThis.lazify.revealInFileManager(paths.logFile));
							}}
							label={translation.Settings.RevealLogs}
							disabled={!paths}
							icon="folder"
						/>

						<LabelButton
							className={SETTINGS_ACTION}
							onClick={reportIssue}
							label={translation.Settings.ReportIssue}
							icon="bug"
						/>
					</div>
				</div>

				{problem ? (
					<SmallText role="alert" tone="error" className="py-3">
						{problem}
					</SmallText>
				) : null}

				<SmallText className="py-3 block leading-5">{t(translation.Settings.DiagnosticsDesc)}</SmallText>
			</div>
		</div>
	);
}
