import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { usePreferredPackageManager } from "@/shared/hooks/use-preferred-package-manager";
import type { DetectedTool } from "@/shared/types/lazify";
import { SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

import { settingsLabels } from "./labels";
import { PackageManagerModal } from "./PackageManagerModal";
import { SectionLabel } from "./SectionLabel";
import { SettingRow } from "./SettingRow";
import { SETTINGS_ACTION, SETTINGS_PANEL } from "./settings-layout";

const JS_PM_NAMES = new Set(["npm", "yarn", "pnpm", "bun"]);

export function JsToolsSection() {
	const { t, i18n } = useTranslation();
	const { preferredPm, setPreferredPm } = usePreferredPackageManager();
	const [scanning, setScanning] = useState(false);
	const [detectedTools, setDetectedTools] = useState<DetectedTool[]>([]);
	const [modalOpen, setModalOpen] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	async function handleScan() {
		setScanning(true);
		setProblem(null);
		try {
			const report = await globalThis.lazify.scanTools(true);
			const pmTools = report.tools.filter((t) => JS_PM_NAMES.has(t.name));
			setDetectedTools(pmTools);
			setModalOpen(true);
		} catch (error) {
			setProblem(errorMessage(error));
		} finally {
			setScanning(false);
		}
	}

	return (
		<>
			<div>
				<SectionLabel>{t(translation.Settings.JsTools)}</SectionLabel>
				<div className={SETTINGS_PANEL}>
					<div>
						<SettingRow
							label={t(translation.Settings.JsPackageManager)}
							description={t(translation.Settings.JsPackageManagerDesc)}
						>
							<div className="flex flex-wrap items-center gap-2">
								<span className="font-mono text-sm font-semibold text-text">{preferredPm}</span>

								<LabelButton
									className={SETTINGS_ACTION}
									icon="refresh-circle"
									loading={scanning}
									onClick={handleScan}
									disabled={scanning}
									label={scanning ? translation.GlobalTerm.Scanning : translation.Settings.ScanPackageManagers}
								/>
							</div>
						</SettingRow>
						{problem ? (
							<SmallText role="alert" tone="error" className="pb-4">
								{settingsLabels(i18n.language).scanFailed} — {problem}
							</SmallText>
						) : null}
					</div>
				</div>
			</div>

			<PackageManagerModal
				open={modalOpen}
				tools={detectedTools}
				current={preferredPm}
				onSelect={setPreferredPm}
				onClose={() => setModalOpen(false)}
			/>
		</>
	);
}
