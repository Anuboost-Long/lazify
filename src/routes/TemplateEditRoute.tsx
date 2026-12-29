import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { appRoute } from "@/app/app-routes";
import { TemplateEditPage } from "@/features/templates/pages/TemplateEditPage";
import { errorMessage } from "@/platform/error-message";
import { useLazifyStore } from "@/shared/hooks/use-lazify-store";

export function TemplateEditRoute() {
	const navigate = useNavigate();
	const { templateId = "" } = useParams();
	const [loadError, setLoadError] = useState<string | null>(null);
	const { selectedImportedTemplate, loadImportedTemplate, removeImportedTemplate, saveImportedTemplateChanges } =
		useLazifyStore();

	useEffect(() => {
		if (!templateId) {
			navigate(appRoute.templates, { replace: true });
			return;
		}

		setLoadError(null);
		void loadImportedTemplate(templateId).catch((error) => {
			setLoadError(errorMessage(error, "Unable to load this template."));
		});
	}, [loadImportedTemplate, navigate, templateId]);

	const activeTemplate = selectedImportedTemplate?.id === templateId ? selectedImportedTemplate : null;

	return (
		<TemplateEditPage
			template={activeTemplate}
			loadError={loadError}
			onBack={() => navigate(appRoute.templates)}
			onSaveTemplate={(id, updates) => saveImportedTemplateChanges(id, updates)}
			onDeleteTemplate={(id) => removeImportedTemplate(id)}
		/>
	);
}
