import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { getLegalRoute } from "@/app/app-routes";
import { translation } from "@/i18n/translation";
import { BodyText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { SectionLabel } from "./SectionLabel";
import { legalItems } from "./settings-config";
import { SETTINGS_PANEL } from "./settings-layout";

export function LegalSection() {
	const { t } = useTranslation();
	const navigate = useNavigate();

	return (
		<div>
			<SectionLabel>{t(translation.Settings.Legal)}</SectionLabel>
			<div className={SETTINGS_PANEL}>
				{legalItems.map((item) => (
					<button
						key={item.slug}
						type="button"
						onClick={() => navigate(getLegalRoute(item.slug))}
						className="group flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-soft"
					>
						<BodyText className="font-semibold">{t(item.label)}</BodyText>
						<UiIcon
							name="arrow-right"
							className="h-4 w-4 text-muted motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 group-hover:text-accent"
						/>
					</button>
				))}
			</div>
		</div>
	);
}
