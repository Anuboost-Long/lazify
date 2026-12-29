import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { ProjectPickerModal } from "@/shared/ui/project-picker/ProjectPickerModal";

import type { ApiEnvironment } from "../types";
import { EnvironmentPicker } from "./EnvironmentPicker";

interface ApiStudioToolbarProps {
	projects: SyncedWorkspaceProject[];
	projectPath: string;
	scanning: boolean;
	scannedAt: string | null;
	missingVariableCount: number;
	environments: ApiEnvironment[];
	activeEnvironmentId: string;
	onProjectChange: (projectPath: string) => void;
	onScan: () => void;
	onSelectEnvironment: (id: string) => void;
	onOpenEnvironment: () => void;
}

function formatScannedAt(scannedAt: string) {
	const at = new Date(scannedAt);

	return `${at.toLocaleDateString()} ${at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

export function ApiStudioToolbar({
	projects,
	projectPath,
	scanning,
	scannedAt,
	missingVariableCount,
	environments,
	activeEnvironmentId,
	onProjectChange,
	onScan,
	onSelectEnvironment,
	onOpenEnvironment,
}: Readonly<ApiStudioToolbarProps>) {
	const { t } = useTranslation();
	const [pickingProject, setPickingProject] = useState(false);
	const projectName =
		projects.find((project) => project.projectPath === projectPath)?.projectName ??
		t(translation.ApiStudio.ChooseProject);

	return (
		<>
			<header
				className={clsx(
					"flex flex-wrap items-center justify-between gap-3 border-b border-border",
					"bg-bg/45 px-4 py-3",
				)}
			>
				<button
					type="button"
					onClick={() => setPickingProject(true)}
					className={clsx(
						"group flex h-10 min-w-0 max-w-[300px] items-center gap-2.5 rounded-lg px-2 pr-3",
						"bg-soft border border-border",
						"text-left transition-colors",
						"hover:border-accent/45",
					)}
				>
					<span className="flex h-6 w-6 shrink-0 items-center justify-center text-muted">
						<UiIcon name="folder" filled className="h-3.5 w-3.5" />
					</span>
					<span className="min-w-0 flex-1">
						<span className="block text-[11px] font-semibold text-muted">{t(translation.ApiStudio.Project)}</span>
						<span className="block truncate text-xs font-semibold text-text" title={projectPath || projectName}>
							{projectName}
						</span>
					</span>
					<UiIcon
						name="arrow-right"
						className="h-3.5 w-3.5 shrink-0 rotate-90 text-muted transition-colors group-hover:text-accent"
					/>
				</button>

				<div className="flex flex-wrap items-center gap-2">
					{scannedAt ? (
						<span title=".lazify/api-studio-routes.json" className="text-[11px] leading-5 text-muted">
							{t(translation.ApiStudio.Scanned)} {formatScannedAt(scannedAt)}
						</span>
					) : null}

					<EnvironmentPicker
						environments={environments}
						activeId={activeEnvironmentId}
						missingCount={missingVariableCount}
						onSelect={onSelectEnvironment}
						onManage={onOpenEnvironment}
					/>

					<button
						type="button"
						disabled={!projectPath || scanning}
						onClick={onScan}
						className={clsx(
							"flex h-10 items-center gap-1.5 rounded-lg border border-border bg-soft px-3",
							"text-xs font-medium text-text transition-colors",
							"hover:bg-text/5 disabled:cursor-not-allowed disabled:opacity-45",
						)}
					>
						<UiIcon
							name={scanning ? "refresh-circle" : "search"}
							className={clsx("h-3.5 w-3.5", scanning && "motion-safe:animate-spin")}
						/>
						{t(scanning ? translation.ApiStudio.Scanning : translation.ApiStudio.ScanRoutes)}
					</button>
				</div>
			</header>

			<ProjectPickerModal
				open={pickingProject}
				projects={projects}
				selectedPath={projectPath}
				title={translation.ApiStudio.ChooseProject}
				emptyMessage={translation.ApiStudio.SyncProjectFirst}
				onSelect={onProjectChange}
				onClose={() => setPickingProject(false)}
			/>
		</>
	);
}
