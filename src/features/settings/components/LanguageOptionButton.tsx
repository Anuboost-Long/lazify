import { useTranslation } from "react-i18next";

import type { SupportedLanguage } from "@/i18n/i18n";
import { BodyText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { SETTINGS_CHOICE } from "./settings-layout";

interface LanguageOptionButtonProps {
	code: SupportedLanguage;
	label: string;
	native: string;
	region: string;
	selected: boolean;
	onSelect: (language: SupportedLanguage) => void;
}

export function LanguageOptionButton({
	code,
	label,
	native,
	region,
	selected,
	onSelect,
}: Readonly<LanguageOptionButtonProps>) {
	const { t } = useTranslation();

	return (
		<button type="button" aria-pressed={selected} onClick={() => onSelect(code)} className={SETTINGS_CHOICE}>
			<div>
				<BodyText className="font-semibold">{native}</BodyText>
				<SmallText className="mt-0.5 leading-5">
					{t(label)} · {t(region)}
				</SmallText>
			</div>
			{selected && <UiIcon name="check-circle" className="ml-auto size-4 shrink-0 text-accent" />}
		</button>
	);
}
