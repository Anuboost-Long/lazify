import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CaptionText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { ProjectPickerPanel } from "@/shared/ui/project-picker/ProjectPickerPanel";

import { monitorLabels } from "./monitor-labels";
import { SetupChoiceRow } from "./SetupChoiceRow";
import { SetupScriptChoices } from "./SetupScriptChoices";

export type SetupStage = "project" | "source" | "script";

interface SetupStageBodyProps {
	stage: SetupStage;
	projects: SyncedWorkspaceProject[];
	project: SyncedWorkspaceProject | null;
	scripts: Record<string, string> | null;
	scriptsFailed: boolean;
	visibleScripts: [string, string][];
	query: string;
	onPickProject: (project: SyncedWorkspaceProject) => void;
	onPickAgentRoute: () => void;
	onPickScriptRoute: () => void;
	onPickScript: (scriptName: string) => void;
}

export function SetupStageBody({
	stage,
	projects,
	project,
	scripts,
	scriptsFailed,
	visibleScripts,
	query,
	onPickProject,
	onPickAgentRoute,
	onPickScriptRoute,
	onPickScript,
}: Readonly<SetupStageBodyProps>) {
	const { t, i18n } = useTranslation();

	const searching = query.trim().length > 0;
	const noMatches =
		searching &&
		((stage === "project" && projects.length === 0) ||
			(stage === "script" && scripts !== null && visibleScripts.length === 0));

	return (
		<>
			{stage === "project" ? (
				<>
					<CaptionText tone="muted" className="mb-1 block px-6">
						{t(translation.Agents.MonitorChooseProjectDesc)}
					</CaptionText>

					<ProjectPickerPanel projects={projects} selectedPath={project?.projectPath} inset onSelect={onPickProject} />
				</>
			) : null}

			{stage === "source" && project ? (
				<>
					<CaptionText tone="muted" className="mb-1 block px-6">
						{t(translation.Agents.MonitorChooseSourceDesc, { project: project.projectName })}
					</CaptionText>

					<div className="mx-5 flex flex-col divide-y divide-border">
						<SetupChoiceRow
							icon="terminal"
							emphasis
							title={t(translation.Agents.MonitorSourceAgent)}
							subtitle={t(translation.Agents.MonitorSourceAgentDesc)}
							onClick={onPickAgentRoute}
						/>

						<SetupChoiceRow
							icon="play"
							title={t(translation.Agents.MonitorSourceScript)}
							subtitle={t(translation.Agents.MonitorSourceScriptDesc)}
							onClick={onPickScriptRoute}
						/>
					</div>
				</>
			) : null}

			{stage === "script" && project ? (
				<>
					<CaptionText tone="muted" className="mb-1 block px-6">
						{t(translation.Agents.MonitorChooseScriptDesc)}
					</CaptionText>

					{scriptsFailed ? (
						<p role="alert" className="px-6 text-xs text-error">
							{monitorLabels(i18n.resolvedLanguage).scriptsFailed}
						</p>
					) : (
						<SetupScriptChoices
							scripts={scripts}
							visibleScripts={visibleScripts}
							isSearching={searching}
							onPickScript={onPickScript}
						/>
					)}
				</>
			) : null}

			{noMatches ? (
				<div className="flex items-center gap-2 px-5 py-3 wrap-anywhere">
					<UiIcon name="search" className="h-5 w-5 text-muted/50" />
					<CaptionText tone="muted">{t(translation.Agents.MonitorNoMatches, { query: query.trim() })}</CaptionText>
				</div>
			) : null}
		</>
	);
}
