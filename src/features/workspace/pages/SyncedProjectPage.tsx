import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";

import { PageActions, PageCrumb } from "@/app/components/PageChrome";
import { EnvPane } from "@/features/env";
import { WorkspaceTaskModal } from "@/features/tasks/components/WorkspaceTaskModal";
import { DependencyPane } from "@/features/workspace/components/DependencyPane";
import { HealthPane } from "@/features/workspace/components/HealthPane";
import { NodeVersionPane } from "@/features/workspace/components/NodeVersionPane";
import { PackageVersionPane } from "@/features/workspace/components/PackageVersionPane";
import { ProjectAgentLauncher } from "@/features/workspace/components/ProjectAgentLauncher";
import { ProjectCodeActions } from "@/features/workspace/components/ProjectCodeActions";
import { ScriptsPane } from "@/features/workspace/components/ScriptsPane";
import { SonarScanPane } from "@/features/workspace/components/sonar-scan/SonarScanPane";
import { SyncedProjectViewer } from "@/features/workspace/components/SyncedProjectViewer";
import { translation } from "@/i18n/translation";
import { errorMessage as reasonOf } from "@/platform/error-message";
import type { ImportedProjectIndexResult, SyncedWorkspaceProject } from "@/shared/types/lazify";
import { BodyText, MonoText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";
import type { SidebarView } from "@/shared/ui/project-tree/sidebar/types";

interface SyncedProjectPageProps {
	busy: boolean;
	syncedProjects: SyncedWorkspaceProject[];
	onNodeVersionChange: (projectPath: string, version: string | null) => void;
	/** Records the opened project as the shared active one, so the Agents page
	 *  lands on the same project the user last had open here. */
	onActiveProject: (projectPath: string) => void;
}

/** Keyed by project, so nothing typed, loading or listed for one project carries over to the next. */
export function SyncedProjectPage(props: Readonly<SyncedProjectPageProps>) {
	const { projectPath = "" } = useParams<{ projectPath: string }>();

	return <SyncedProject key={projectPath} projectPath={projectPath} {...props} />;
}

function SyncedProject({
	projectPath,
	busy,
	syncedProjects,
	onNodeVersionChange,
	onActiveProject,
}: Readonly<SyncedProjectPageProps & { projectPath: string }>) {
	const { t } = useTranslation();
	const [searchParams] = useSearchParams();
	const revealFilePath = searchParams.get("file");
	const revealLine = Number(searchParams.get("line"));
	const reveal = revealFilePath
		? {
				filePath: revealFilePath,
				line: Number.isFinite(revealLine) && revealLine > 0 ? revealLine : null,
			}
		: null;

	const [loading, setLoading] = useState(false);
	const [projectData, setProjectData] = useState<ImportedProjectIndexResult | null>(null);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);

	const [agentPickerOpen, setAgentPickerOpen] = useState(false);
	const [addingTask, setAddingTask] = useState(false);

	const [installing, setInstalling] = useState(false);
	const [installFeedback, setInstallFeedback] = useState<{
		tone: "success" | "error";
		message: string;
	} | null>(null);

	const syncedProject = syncedProjects.find((p) => p.projectPath === projectPath) ?? null;
	const lastSyncedAt = syncedProject?.lastSyncedAt;

	// Opening a project here makes it the shared active project.
	useEffect(() => {
		if (syncedProject) onActiveProject(syncedProject.projectPath);
	}, [syncedProject, onActiveProject]);

	useEffect(() => {
		if (!syncedProject) {
			setProjectData(null);
			return;
		}

		let cancelled = false;

		const load = async () => {
			try {
				setLoading(true);
				setErrorMessage(null);
				const result = await globalThis.lazify.importProjectIndexFromDirectory(projectPath);
				if (!cancelled) setProjectData(result);
			} catch (error) {
				if (!cancelled) {
					setProjectData(null);
					setErrorMessage(reasonOf(error, t(translation.SyncedProject.LoadError)));
				}
			} finally {
				if (!cancelled) setLoading(false);
			}
		};

		void load();
		return () => {
			cancelled = true;
		};
	}, [projectPath, lastSyncedAt]);

	const handleInstallDependencies = async () => {
		if (!syncedProject) return;
		setInstalling(true);
		setInstallFeedback(null);
		try {
			const result = await globalThis.lazify.installProjectDependencies(syncedProject.projectPath);
			setInstallFeedback(
				result.success
					? {
							tone: "success",
							message: t(translation.SyncedProject.InstallSuccess),
						}
					: {
							tone: "error",
							message: t(translation.SyncedProject.InstallError),
						},
			);
		} catch {
			setInstallFeedback({
				tone: "error",
				message: t(translation.SyncedProject.InstallError),
			});
		} finally {
			setInstalling(false);
		}
	};

	/* The project tools, reachable from the workbench's right-hand rail. Every
     one stays mounted while the panel is closed — a running script lives in
     the Scripts pane's own state, and unmounting it would strand the process. */
	const toolViews: SidebarView[] = syncedProject
		? [
				{
					id: "health",
					label: t(translation.HealthPane.Title),
					icon: "activity",
					content: <HealthPane projectPath={syncedProject.projectPath} />,
				},
				{
					id: "sonar",
					label: t(translation.SonarScan.Title),
					icon: "radar",
					content: <SonarScanPane projectPath={syncedProject.projectPath} />,
				},
				{
					id: "runtime",
					label: t(translation.NodeVersionPane.Title),
					icon: "terminal",
					content: (
						<NodeVersionPane
							projectPath={syncedProject.projectPath}
							pinnedVersion={syncedProject.nodeVersion}
							onVersionChange={(version) => onNodeVersionChange(syncedProject.projectPath, version)}
						/>
					),
				},
				{
					id: "scripts",
					label: t(translation.ScriptsPane.Title),
					icon: "play",
					content: <ScriptsPane projectPath={syncedProject.projectPath} />,
				},
				{
					id: "dependencies",
					label: t(translation.DependencyPane.Title),
					icon: "package",
					content: <DependencyPane projectPath={syncedProject.projectPath} />,
				},
				{
					id: "packages",
					label: t(translation.PackageDoctor.Title),
					icon: "health-cross",
					content: <PackageVersionPane projectPath={syncedProject.projectPath} />,
				},
				{
					id: "env",
					label: t(translation.EnvPane.Title),
					icon: "key",
					content: <EnvPane projectPath={syncedProject.projectPath} />,
				},
			]
		: [];

	return (
		<div className="flex h-full min-h-0 flex-col gap-3">
			<WorkspaceTaskModal
				open={addingTask}
				projectPath={projectPath}
				projects={syncedProjects}
				onClose={() => setAddingTask(false)}
			/>

			{/* The page's identity and actions live in the shell's top bar, so the
          page body starts straight at the content. "Workspace" in the
          breadcrumb is the way back. */}
			<PageCrumb>
				<span className="shrink-0 text-xs text-muted/50">/</span>
				<MonoText as="span" title={projectPath} className="truncate text-xs text-text">
					{syncedProject?.projectName ?? t(translation.SyncedProject.Title)}
				</MonoText>
			</PageCrumb>

			{syncedProject && (
				<PageActions>
					<LabelButton label={translation.Tasks.AddTask} icon="plus" onClick={() => setAddingTask(true)} />
					<LabelButton
						label={installing ? translation.SyncedProject.Installing : translation.SyncedProject.InstallDependencies}
						icon="package"
						variant="accent"
						loading={installing}
						onClick={() => void handleInstallDependencies()}
						disabled={busy || installing}
					/>
				</PageActions>
			)}

			{/* ── Feedback: dependency installation result ── */}
			{installFeedback && (
				<section
					className={
						installFeedback.tone === "success"
							? "shrink-0 rounded-xl border border-border bg-soft px-4 py-3"
							: "shrink-0 rounded-xl border border-error/30 bg-error/10 px-4 py-3"
					}
				>
					<BodyText
						className={
							installFeedback.tone === "success"
								? "text-sm leading-6 text-text"
								: "wrap-anywhere text-sm leading-6 text-error"
						}
					>
						{installFeedback.message}
					</BodyText>
				</section>
			)}

			{/* ── Feedback: project no longer in workspace ── */}
			{!syncedProject && (
				<section className="shrink-0 rounded-xl border border-border bg-soft px-4 py-3">
					<BodyText tone="muted" className="text-sm leading-6">
						{t(translation.SyncedProject.NotSyncedAnymore)}
					</BodyText>
				</section>
			)}

			{/* ── Feedback: failed to load project index ── */}
			{errorMessage && (
				<section className="shrink-0 rounded-xl border border-error/30 bg-error/10 px-4 py-3">
					<BodyText className="wrap-anywhere text-sm leading-6 text-error">{errorMessage}</BodyText>
				</section>
			)}

			{/* ── Feedback: project index loading ── */}
			{loading && !projectData && (
				<section className="shrink-0 rounded-xl border border-border bg-soft px-4 py-3">
					<div className="flex items-center gap-3 text-sm text-muted">
						<UiIcon name="refresh-circle" className="h-4 w-4 motion-safe:animate-spin text-accent" />
						{t(translation.SyncedProject.Loading)}
					</div>
				</section>
			)}

			{/* ── Workbench: explorer, editor, and the project tool rail ── */}
			{syncedProject && projectData && (
				<div className="min-h-0 flex-1">
					<ProjectCodeActions projectPath={syncedProject.projectPath}>
						<SyncedProjectViewer
							allowGitStatus
							busy={busy || loading}
							editable
							project={projectData}
							reveal={reveal}
							toolViews={toolViews}
							onOpenConsole={() => void globalThis.lazify.openTerminal(syncedProject.projectPath)}
							onStartAgent={() => setAgentPickerOpen(true)}
						/>
					</ProjectCodeActions>
				</div>
			)}

			{syncedProject && (
				<ProjectAgentLauncher
					open={agentPickerOpen}
					projectPath={syncedProject.projectPath}
					onClose={() => setAgentPickerOpen(false)}
				/>
			)}
		</div>
	);
}
