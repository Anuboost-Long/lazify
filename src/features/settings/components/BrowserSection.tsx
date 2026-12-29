import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { useBrowserSettings } from "@/shared/hooks/use-browser-settings";

import { SearchEnginePicker } from "./SearchEnginePicker";
import { SectionLabel } from "./SectionLabel";
import { SettingRow } from "./SettingRow";
import { SETTINGS_PANEL } from "./settings-layout";
import { ToggleSwitch } from "./ToggleSwitch";

export function BrowserSection() {
	const { t } = useTranslation();
	const { restoreTabs, setRestoreTabs } = useBrowserSettings();

	return (
		<div className="space-y-6">
			<div>
				<SectionLabel description={t(translation.Settings.SearchEngineDesc)}>
					{t(translation.Settings.SearchEngine)}
				</SectionLabel>
				<SearchEnginePicker />
			</div>

			<div>
				<SectionLabel>{t(translation.Settings.BrowserSession)}</SectionLabel>
				<div className={SETTINGS_PANEL}>
					<div>
						<SettingRow
							label={t(translation.Settings.RestoreTabs)}
							description={t(translation.Settings.RestoreTabsDesc)}
						>
							<ToggleSwitch enabled={restoreTabs} onChange={setRestoreTabs} />
						</SettingRow>
					</div>
				</div>
			</div>
		</div>
	);
}
