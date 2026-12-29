import { useNavigate } from "react-router-dom";

import { appRoute, getTemplateEditRoute } from "@/app/app-routes";
import { TemplatesPage } from "@/features/templates/pages/TemplatesPage";
import { useDamagedTemplates } from "@/shared/hooks/lazify-store/use-damaged-templates";
import { useLazifyStore } from "@/shared/hooks/use-lazify-store";

export function TemplatesRoute() {
	const navigate = useNavigate();
	const damagedFiles = useDamagedTemplates();
	const { importedTemplateOptions, removeImportedTemplate } = useLazifyStore();

	return (
		<TemplatesPage
			importedTemplateOptions={importedTemplateOptions}
			damagedFiles={damagedFiles}
			onSelectTemplate={(templateId) => navigate(getTemplateEditRoute(templateId))}
			onDeleteTemplate={(templateId) => removeImportedTemplate(templateId)}
			onImportProject={() => navigate(appRoute.templateImport)}
		/>
	);
}
