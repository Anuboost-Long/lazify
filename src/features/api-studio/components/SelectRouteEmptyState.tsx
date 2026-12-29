import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { SmallText } from "@/shared/typography";

export function SelectRouteEmptyState() {
	const { t } = useTranslation();

	return (
		<div className="flex-1 border-t border-border px-4 py-4">
			<div className="max-w-sm">
				<p className="text-sm font-semibold text-text">{t(translation.ApiStudio.SelectRouteTitle)}</p>
				<SmallText className="mt-1 leading-5">{t(translation.ApiStudio.SelectRouteDescription)}</SmallText>
			</div>
		</div>
	);
}
