import { useNavigate } from "react-router-dom";

import { getWorkspaceFileRoute } from "@/app/app-routes";
import { CodeAtlasPage } from "@/features/code-atlas/pages/CodeAtlasPage";
import { useLazifyStore } from "@/shared/hooks/use-lazify-store";

export function CodeAtlasRoute() {
	const navigate = useNavigate();
	const { syncedWorkspaceProjects, activeProjectPath } = useLazifyStore();

	return (
		<CodeAtlasPage
			projects={syncedWorkspaceProjects}
			activeProjectPath={activeProjectPath}
			onOpenSource={(projectPath, filePath, line) => navigate(getWorkspaceFileRoute(projectPath, filePath, line))}
		/>
	);
}
