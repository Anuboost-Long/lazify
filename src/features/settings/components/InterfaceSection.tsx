import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { useInterfaceSettings } from "@/shared/hooks/use-interface-settings";

import { SectionLabel } from "./SectionLabel";
import { SettingRow } from "./SettingRow";
import { SETTINGS_PANEL } from "./settings-layout";
import { ToggleSwitch } from "./ToggleSwitch";
import { ZoomControl } from "./ZoomControl";

export function InterfaceSection() {
	const { t } = useTranslation();
	const { compactSidebar, setCompactSidebar, reduceMotion, setReduceMotion, showTooltips, setShowTooltips } =
		useInterfaceSettings();

	return (
		<div>
			<SectionLabel>{t(translation.Settings.Interface)}</SectionLabel>
			<div className={SETTINGS_PANEL}>
				<div>
					<SettingRow label={t(translation.Settings.Zoom)} description={t(translation.Settings.ZoomDesc)}>
						<ZoomControl />
					</SettingRow>
				</div>
				<div>
					<SettingRow
						label={t(translation.Settings.CompactSidebar)}
						description={t(translation.Settings.CompactSidebarDesc)}
					>
						<ToggleSwitch enabled={compactSidebar} onChange={setCompactSidebar} />
					</SettingRow>
				</div>
				<div>
					<SettingRow
						label={t(translation.Settings.ReduceMotion)}
						description={t(translation.Settings.ReduceMotionDesc)}
					>
						<ToggleSwitch enabled={reduceMotion} onChange={setReduceMotion} />
					</SettingRow>
				</div>
				<div>
					<SettingRow
						label={t(translation.Settings.ShowTooltips)}
						description={t(translation.Settings.ShowTooltipsDesc)}
					>
						<ToggleSwitch enabled={showTooltips} onChange={setShowTooltips} />
					</SettingRow>
				</div>
			</div>
		</div>
	);
}
