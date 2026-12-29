import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { appRoute } from "@/app/app-routes";
import { translation } from "@/i18n/translation";
import { BodyText, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";

import { SectionLabel } from "./SectionLabel";
import { SETTINGS_ACTION, SETTINGS_PANEL, SETTINGS_ROW } from "./settings-layout";

/** The first-launch import, offered again (D-8). Running it twice adds only what's new. */
export function ImportSection() {
	const { t } = useTranslation();
	const navigate = useNavigate();

	return (
		<div>
			<SectionLabel>{t(translation.Settings.ImportData)}</SectionLabel>

			<div className={SETTINGS_PANEL}>
				<div className={SETTINGS_ROW}>
					<div className="min-w-0 flex-[1_1_12rem]">
						<BodyText className="font-semibold">{t(translation.Settings.ImportSource)}</BodyText>
						<SmallText className="mt-0.5 block leading-5">{t(translation.Settings.ImportDesc)}</SmallText>
					</div>

					<LabelButton
						className={SETTINGS_ACTION}
						onClick={() => navigate(appRoute.electronImport)}
						label={translation.Settings.ImportAction}
						icon="download"
					/>
				</div>
			</div>
		</div>
	);
}
