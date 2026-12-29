import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { useInterfaceSettings } from "@/shared/hooks/use-interface-settings";
import { SmallText } from "@/shared/typography";

import { useKeepAwake } from "../hooks/use-keep-awake";
import { FileOpenSection } from "./FileOpenSection";
import { JsToolsSection } from "./JsToolsSection";
import { settingsLabels } from "./labels";
import { SectionLabel } from "./SectionLabel";
import { SettingRow } from "./SettingRow";
import { SETTINGS_PANEL } from "./settings-layout";
import { ToggleSwitch } from "./ToggleSwitch";

export function BehaviorSection() {
	const { t, i18n } = useTranslation();
	const { openAgentAfterSend, setOpenAgentAfterSend, rememberRoute, setRememberRoute } = useInterfaceSettings();
	const { keepAwake, problem, updateKeepAwake } = useKeepAwake();

	return (
		<div className="flex flex-col gap-6">
			<FileOpenSection />

			<div>
				<SectionLabel>{t(translation.Settings.WhenYouAct)}</SectionLabel>
				<div className={SETTINGS_PANEL}>
					<div>
						<SettingRow
							label={t(translation.Settings.OpenAgentAfterSend)}
							description={t(translation.Settings.OpenAgentAfterSendDesc)}
						>
							<ToggleSwitch enabled={openAgentAfterSend} onChange={setOpenAgentAfterSend} />
						</SettingRow>
					</div>
					<div>
						<SettingRow
							label={t(translation.Settings.RememberRoute)}
							description={t(translation.Settings.RememberRouteDesc)}
						>
							<ToggleSwitch enabled={rememberRoute} onChange={setRememberRoute} />
						</SettingRow>
					</div>
				</div>
			</div>

			<div>
				<SectionLabel>{t(translation.Settings.WhileAgentsWork)}</SectionLabel>
				<div className={SETTINGS_PANEL}>
					<SettingRow label={t(translation.Settings.KeepAwake)} description={t(translation.Settings.KeepAwakeDesc)}>
						<ToggleSwitch enabled={keepAwake} onChange={updateKeepAwake} />
					</SettingRow>
					{problem ? (
						<SmallText role="alert" tone="error" className="py-3">
							{settingsLabels(i18n.language).saveFailed} — {problem}
						</SmallText>
					) : null}
				</div>
			</div>

			<JsToolsSection />
		</div>
	);
}
