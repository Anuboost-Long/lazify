import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { useLazifyStore } from "@/shared/hooks/use-lazify-store";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

import { ProjectPickerList } from "./ProjectPickerList";
import { ProjectSyncButton } from "./ProjectSyncButton";

interface ProjectPickerPanelProps {
	projects: SyncedWorkspaceProject[];
	selectedPath?: string;
	emptyMessage?: string;
	inset?: boolean;
	className?: string;
	onSelect: (project: SyncedWorkspaceProject) => void;
}

export function ProjectPickerPanel({
	projects,
	selectedPath,
	emptyMessage,
	inset = false,
	className,
	onSelect,
}: Readonly<ProjectPickerPanelProps>) {
	const { t } = useTranslation();
	const { syncWorkspaceProject, setActiveProjectPath } = useLazifyStore();
	const [syncing, setSyncing] = useState(false);
	const [syncError, setSyncError] = useState<string | null>(null);

	const shown = useRef(true);

	useEffect(() => {
		shown.current = true;
		return () => {
			shown.current = false;
		};
	}, []);

	const syncProject = async () => {
		try {
			setSyncError(null);
			setSyncing(true);
			const project = await syncWorkspaceProject();
			if (project && shown.current) {
				setActiveProjectPath(project.projectPath);
				onSelect(project);
			}
		} catch (error) {
			setSyncError(errorMessage(error, t(translation.Workspace.SyncError)));
		} finally {
			setSyncing(false);
		}
	};

	return (
		<div className={clsx("flex min-h-0 flex-1 flex-col", className)}>
			<div
				className={clsx(
					"scroll-visible grid min-h-0 flex-1 auto-rows-max grid-cols-1 content-start gap-2 overflow-y-auto py-2",
					"sm:grid-cols-2",
					inset && "px-6",
				)}
			>
				<ProjectPickerList
					projects={projects}
					selectedPath={selectedPath}
					emptyMessage={emptyMessage}
					onSelect={onSelect}
				/>
			</div>

			<footer className={clsx("shrink-0 border-t border-border py-3", inset && "px-6")}>
				<ProjectSyncButton syncing={syncing} onClick={() => void syncProject()} />
				{syncError ? <p className="mt-2 px-1 text-xs leading-5 text-error">{syncError}</p> : null}
			</footer>
		</div>
	);
}
