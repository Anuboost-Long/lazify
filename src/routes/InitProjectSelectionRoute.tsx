import { useNavigate } from "react-router-dom";

import { appRoute } from "@/app/app-routes";
import { InitProjectSelectionPage } from "@/features/init/pages/InitProjectSelectionPage";
import { useDamagedTemplates } from "@/shared/hooks/lazify-store/use-damaged-templates";
import { useLazifyStore } from "@/shared/hooks/use-lazify-store";

export function InitProjectSelectionRoute() {
	const navigate = useNavigate();
	const damagedFiles = useDamagedTemplates();
	const {
		importedTemplateOptions,
		initSourceMode,
		templateOptions,
		loadImportedTemplate,
		setInitSourceMode,
		setSelectedTemplateId,
	} = useLazifyStore();

	const handleSourceMode = (value: "stack" | "imported") => {
		setInitSourceMode(value);
		if (value === "stack") {
			void loadImportedTemplate("");
		} else {
			setSelectedTemplateId("");
		}
	};

	return (
		<InitProjectSelectionPage
			importedTemplateOptions={importedTemplateOptions}
			damagedFiles={damagedFiles}
			sourceMode={initSourceMode}
			templateOptions={templateOptions}
			onSelectSourceMode={handleSourceMode}
			onSelectTemplate={(templateId) => {
				setSelectedTemplateId(templateId);
				if (templateId) navigate(appRoute.initProjectSetup);
			}}
			onSelectImportedTemplate={(templateId) => {
				void loadImportedTemplate(templateId).then(() => {
					if (templateId) navigate(appRoute.initProjectSetup);
				});
			}}
			onOpenTemplates={() => navigate(appRoute.templates)}
		/>
	);
}
