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

const FIELD_CLASS =
	"mt-2 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent";

export function AssistantPersonalitySettings() {
	const { t } = useTranslation();
	const { personality, callMe } = useSyncExternalStore(subscribeAssistantSettings, assistantSettings);

	return (
		<div className="border-t border-border pt-6">
			<SectionLabel>{t(translation.Settings.AssistantPersonality)}</SectionLabel>
			<div className="divide-y divide-border rounded-2xl border border-border bg-soft">
				<label className="block px-5 py-4">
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
				<label className="block px-5 py-4">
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
