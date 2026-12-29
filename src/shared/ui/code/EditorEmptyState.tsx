import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { BodyText, SmallText } from "@/shared/typography";

export function EditorEmptyState() {
	const { t } = useTranslation();

	return (
		<div className="h-full w-full overflow-auto bg-bg p-5 text-left">
			<div className="max-w-sm">
				<BodyText className="font-semibold">{t(translation.ProjectTree.SelectFileToPreview)}</BodyText>
				<SmallText className="mt-1">{t(translation.ProjectTree.SelectFileToPreviewDesc)}</SmallText>
			</div>
		</div>
	);
}
