import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import { RuntimeCard } from "./RuntimeCard";
import { SectionLabel } from "./SectionLabel";
import { applicationInfoItems } from "./settings-config";
import { SETTINGS_PANEL } from "./settings-layout";

export function ApplicationInfoSection() {
	const { t } = useTranslation();

	return (
		<div>
			<SectionLabel>{t(translation.Settings.Application)}</SectionLabel>
			<div className={SETTINGS_PANEL}>
				{applicationInfoItems.map((item) => (
					<RuntimeCard key={item.label} label={item.label} value={item.value} />
				))}
			</div>
		</div>
	);
}
