import { useTranslation } from "react-i18next";

import { changeLanguage, LANGUAGE_STORAGE_KEY, normalizeLanguage, type SupportedLanguage } from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { inTurn } from "@/shared/lib/in-turn";

import { DateTimeSection } from "./DateTimeSection";
import { LanguageOptionButton } from "./LanguageOptionButton";
import { SectionLabel } from "./SectionLabel";
import { languages } from "./settings-config";
import { SETTINGS_PANEL } from "./settings-layout";

// A language that loads slowly must not replace one chosen after it.
const oneAtATime = inTurn();

export function LanguageSection() {
	const { t, i18n } = useTranslation();
	const selected = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);

	const handleLanguageChange = (language: SupportedLanguage) => {
		globalThis.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
		void oneAtATime(() => changeLanguage(language));
	};

	return (
		<div className="flex flex-col gap-6">
			<div>
				<SectionLabel>{t(translation.Settings.InterfaceLanguage)}</SectionLabel>
				<div className={SETTINGS_PANEL}>
					{languages.map((language) => (
						<LanguageOptionButton
							key={language.code}
							code={language.code}
							label={language.label}
							native={language.native}
							region={language.region}
							selected={selected === language.code}
							onSelect={handleLanguageChange}
						/>
					))}
				</div>
			</div>

			<DateTimeSection />
		</div>
	);
}
