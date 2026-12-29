import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import {
	assistantSettings,
	CALL_ME_MAX_LENGTH,
	PERSONALITY_MAX_LENGTH,
	subscribeAssistantSettings,
	updateAssistantSettings,
} from "@/features/agents/lib/assistant/assistant-settings";
import { translation } from "@/i18n/translation";
import { BodyText, SmallText } from "@/shared/typography";

import { SectionLabel } from "./SectionLabel";
import { SETTINGS_PANEL } from "./settings-layout";

const FIELD_CLASS =
	"mt-2 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent";

export function AssistantPersonalitySettings() {
	const { t } = useTranslation();
	const { personality, callMe } = useSyncExternalStore(subscribeAssistantSettings, assistantSettings);

	return (
		<div>
			<SectionLabel>{t(translation.Settings.AssistantPersonality)}</SectionLabel>
			<div className={SETTINGS_PANEL}>
				<label className="block py-3">
					<BodyText className="font-semibold">{t(translation.Settings.CallMe)}</BodyText>
					<SmallText className="mt-0.5 leading-5">{t(translation.Settings.CallMeDesc)}</SmallText>
					<input
						className={FIELD_CLASS}
						value={callMe}
						maxLength={CALL_ME_MAX_LENGTH}
						placeholder={t(translation.Settings.CallMePlaceholder)}
						onChange={(event) => updateAssistantSettings({ callMe: event.target.value })}
					/>
				</label>
				<label className="block py-3">
					<BodyText className="font-semibold">{t(translation.Settings.Tone)}</BodyText>
					<SmallText className="mt-0.5 leading-5">{t(translation.Settings.ToneDesc)}</SmallText>
					<textarea
						className={FIELD_CLASS}
						rows={3}
						value={personality}
						maxLength={PERSONALITY_MAX_LENGTH}
						placeholder={t(translation.Settings.TonePlaceholder)}
						onChange={(event) => updateAssistantSettings({ personality: event.target.value })}
					/>
				</label>
			</div>
		</div>
	);
}
