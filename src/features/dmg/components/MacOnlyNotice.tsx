import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { BodyText, CardTitle } from "@/shared/typography";

import { dmgLabels } from "../labels";

/**
 * The whole page, everywhere that is not macOS.
 *
 * `hdiutil`, `ditto` and `sips` are macOS tools, and a `.app` only means
 * anything there. Rather than fail at the end of a build, the page says so.
 */
export function MacOnlyNotice() {
	const { t, i18n } = useTranslation();

	return (
		<div className="mx-auto flex w-full max-w-3xl flex-col items-start gap-2 rounded-xl border border-border bg-soft/50 p-5">
			<CardTitle>{t(translation.DmgCompiler.Title)}</CardTitle>
			<BodyText tone="muted" className="leading-relaxed">
				{t(translation.DmgCompiler.MacOnly)}
			</BodyText>
			<BodyText>{dmgLabels(i18n.language).mac}</BodyText>
		</div>
	);
}
