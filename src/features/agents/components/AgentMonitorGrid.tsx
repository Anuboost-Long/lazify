import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { monitorLabels } from "@/features/agents/components/monitor/monitor-labels";
import { monitorGrid, useMonitorWidth } from "@/features/agents/hooks/monitor-grid";
import { translation } from "@/i18n/translation";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CaptionText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { MonitorWorkspace } from "../hooks/monitor-session-registry";
import { useBusyRunIds } from "../hooks/use-busy-run-ids";
import type {
	MonitorColumns,
	MonitorPanels,
	MonitorPanel,
	MonitorPanelDimensions,
	MonitorPanelSize,
} from "../hooks/use-monitor-panels";
import { usePanelReorder } from "../hooks/use-panel-reorder";
import { usePanelResize } from "../hooks/use-panel-resize";
import { launchSwarm } from "../lib/swarm/swarm-plan";
import { AgentMonitorPanel } from "./AgentMonitorPanel";
import { AgentMonitorSlot } from "./AgentMonitorSlot";
import { MonitorModals } from "./monitor/MonitorModals";
import { MonitorProjects, MonitorTasks, monitorProjects } from "./monitor/MonitorNavigation";
import { SwarmLaunchModal } from "./monitor/SwarmLaunchModal";
import { LeaderContact } from "./swarm/LeaderContact";

interface AgentMonitorGridProps {
	projects: SyncedWorkspaceProject[];
	panels: MonitorPanel[];

	onStart: (input: {
		projectPath: string;
		kind: "agent" | "script";
		sourceId: string;
		resumeSessionId?: string;
		workspaceId?: string;
		title?: string;
		instruction?: string;
	}) => Promise<string | null>;
	onClear: (runId: string) => void;

	onSetSize: (runId: string, size: MonitorPanelSize) => void;
	onSetDimensions: (runId: string, dimensions: MonitorPanelDimensions) => void;

	onRename: (runId: string, title: string) => void;

	onReorder: (fromRunId: string, toRunId: string) => void;

	onTidyUp: (columns: number, runIds: string[]) => void;

	columns: MonitorColumns;
	onColumnsChange: (columns: MonitorColumns) => void;

	waitingRunIds: string[];

	targetRunId: string | null;
	onSelectPanel: (runId: string) => void;

	rail: ReactNode;

	availableAgents: AgentDescriptor[];
	onCreateAgent: (input: { label: string; command: string; image?: string }) => Promise<void>;
	onDeleteAgent: (agentId: string) => Promise<void>;
	workspaces: MonitorWorkspace[];
	scope: MonitorPanels["scope"];
	onSelectWorkspace: MonitorPanels["setActiveWorkspace"];
	onCreateWorkspace: MonitorPanels["createWorkspace"];
	onRemoveWorkspace: (workspaceId: string) => void;
}

export function AgentMonitorGrid({
	projects,
	panels,
	onStart,
	onClear,
	onSetSize,
	onSetDimensions,
	onRename,
	onReorder,
	onTidyUp,
	columns,
	onColumnsChange,
	waitingRunIds,
	targetRunId,
	onSelectPanel,
	rail,
	availableAgents,
	onCreateAgent,
	onDeleteAgent,
	workspaces,
	scope,
	onSelectWorkspace,
	onCreateWorkspace,
	onRemoveWorkspace,
}: Readonly<AgentMonitorGridProps>) {
	const { t, i18n } = useTranslation();
	const busyRunIds = useBusyRunIds();
	const labels = monitorLabels(i18n.resolvedLanguage);

	const [choosing, setChoosing] = useState(false);

	const [agentProject, setAgentProject] = useState<SyncedWorkspaceProject | null>(null);

	const [setupRun, setSetupRun] = useState(0);
	const restartSetup = useCallback(() => setSetupRun((run) => run + 1), []);

	const gridRef = useRef<HTMLDivElement | null>(null);

	const { draggingId, dropTargetId, startDrag } = usePanelReorder(onReorder);
	const { resizing, startResize } = usePanelResize(onSetDimensions, gridRef);

	const [pickingLayout, setPickingLayout] = useState(false);

	const [sizingRunId, setSizingRunId] = useState<string | null>(null);
	const [renamingRunId, setRenamingRunId] = useState<string | null>(null);

	const [launchingSwarm, setLaunchingSwarm] = useState(false);
	const { projectPath, activeWorkspace, contact, leaders, visiblePanels } = scope;
	const choices = monitorProjects(projects, panels);
	const project = choices.find((item) => item.projectPath === projectPath);
	const launchProjects = projectPath ? projects.filter((item) => item.projectPath === projectPath) : projects;
	const groups = new Map(workspaces.map((task) => [task.id, task]));
	const width = useMonitorWidth(gridRef);
	const grid = useMemo(
		() => monitorGrid(width, columns, visiblePanels, resizing),
		[width, columns, visiblePanels, resizing],
	);

	const openSizeChooser = useCallback((runId: string) => setSizingRunId(runId), []);
	const openRenameDialog = useCallback((runId: string) => setRenamingRunId(runId), []);
	const openSetup = useCallback(() => {
		restartSetup();
		setChoosing(true);
	}, [restartSetup]);

	const sizingPanel = panels.find((panel) => panel.runId === sizingRunId) ?? null;
	const renamingPanel = panels.find((panel) => panel.runId === renamingRunId) ?? null;

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-bg">
			<MonitorProjects projects={choices} path={projectPath} select={onSelectWorkspace} />
			<div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-soft px-3 py-2">
				<div className="flex min-w-0 items-center gap-2">
					<SmallText className="max-w-52 truncate font-semibold text-text!">
						{project?.projectName ?? t(translation.Agents.LiveMonitor)}
					</SmallText>
					<CaptionText className="rounded bg-text/5 px-1.5 py-0.5 tabular-nums">{visiblePanels.length}</CaptionText>
				</div>

				<div className="flex min-w-0 flex-wrap items-center gap-1.5">
					<button
						type="button"
						onClick={openSetup}
						className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-semibold text-bg hover:bg-accentHover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
					>
						<UiIcon name="plus" className="size-4" />
						{t(translation.Agents.MonitorAddPanel)}
					</button>
					<button
						type="button"
						onClick={() => setLaunchingSwarm(true)}
						className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border bg-bg px-2.5 text-xs font-medium text-text hover:border-accent/50 hover:bg-accent/10"
					>
						<UiIcon name="network" className="size-4" /> {labels.start}
					</button>
					{visiblePanels.length > 0 ? (
						<button
							type="button"
							className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-text hover:bg-text/5"
							onClick={() =>
								onTidyUp(
									grid.columns,
									visiblePanels.map((panel) => panel.runId),
								)
							}
						>
							<UiIcon name="sparks" className="size-4 text-muted" />
							{t(translation.Agents.MonitorTidy)}
						</button>
					) : null}
					<button
						type="button"
						data-tour="monitor-layout"
						className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-text hover:bg-text/5"
						onClick={() => setPickingLayout(true)}
					>
						<UiIcon name="multi-window" className="size-4 text-muted" />
						{t(translation.Agents.MonitorLayout)}
					</button>
				</div>
				{visiblePanels.length > 0 ? (
					<div className="ml-auto flex min-w-0 max-w-full overflow-x-auto">{rail}</div>
				) : null}
			</div>

			{project && (
				<MonitorTasks
					key={project.projectPath}
					project={project}
					panels={panels}
					workspaces={workspaces}
					active={activeWorkspace}
					select={onSelectWorkspace}
					remove={onRemoveWorkspace}
					create={onCreateWorkspace}
				/>
			)}
			{activeWorkspace?.leaderManaged && (
				<>
					<LeaderContact
						key={activeWorkspace.id + ":" + (contact?.runId ?? "")}
						workspace={activeWorkspace}
						panel={contact || undefined}
					/>
				</>
			)}
			<div className="flex min-h-0 flex-1">
				<div className="min-h-0 min-w-0 flex-1 overflow-y-auto pb-3 pt-2 sm:pb-4">
					<div ref={gridRef} style={grid.style} className="grid min-h-full content-start">
						{visiblePanels.map((panel, index) => (
							<AgentMonitorPanel
								key={panel.id}
								panel={panel}
								leader={leaders.has(panel)}
								selected={panel.runId === targetRunId}
								waiting={waitingRunIds.includes(panel.runId)}
								busy={busyRunIds.has(panel.runId)}
								workspaceName={panel.workspaceId ? groups.get(panel.workspaceId)?.name : undefined}
								task={!!panel.workspaceId && groups.get(panel.workspaceId)?.kind === "task"}
								placement={grid.placements[index]}
								onSelect={onSelectPanel}
								onPickSize={openSizeChooser}
								onRename={openRenameDialog}
								onClear={onClear}
								dragging={draggingId === panel.runId}
								dropTarget={dropTargetId === panel.runId && draggingId !== panel.runId}
								onDragStart={startDrag}
								onResizeStart={startResize}
							/>
						))}

						<AgentMonitorSlot invite={visiblePanels.length === 0} onAdd={openSetup} />
					</div>
				</div>
			</div>

			<MonitorModals
				projects={launchProjects}
				renamingPanel={renamingPanel}
				onRename={onRename}
				onCloseRename={() => setRenamingRunId(null)}
				sizingPanel={sizingPanel}
				onSetSize={onSetSize}
				onCloseSize={() => setSizingRunId(null)}
				pickingLayout={pickingLayout}
				columns={columns}
				onColumnsChange={onColumnsChange}
				onCloseLayout={() => setPickingLayout(false)}
				setupKey={setupRun}
				choosing={choosing}
				onCloseChoosing={() => {
					setChoosing(false);
					setAgentProject(null);
				}}
				onPickScript={(project, scriptName) => {
					setChoosing(false);
					void onStart({
						projectPath: project.projectPath,
						kind: "script",
						sourceId: scriptName,
						workspaceId: activeWorkspace?.id,
					});
				}}
				onPickAgentRoute={(project) => {
					setAgentProject(project);
				}}
				agentProject={agentProject}
				availableAgents={availableAgents}
				onSelectAgent={(agentId, resumeSessionId) => {
					if (!agentProject) return;
					void onStart({
						projectPath: agentProject.projectPath,
						kind: "agent",
						sourceId: agentId,
						resumeSessionId,
						workspaceId: activeWorkspace?.id,
					});
					setChoosing(false);
					setAgentProject(null);
					restartSetup();
				}}
				onCloseAgentPicker={() => {
					setAgentProject(null);
					setChoosing(false);
					restartSetup();
				}}
				onBackFromAgentPicker={() => {
					setAgentProject(null);
					setChoosing(true);
				}}
				onCreateAgent={onCreateAgent}
				onDeleteAgent={onDeleteAgent}
			/>

			<SwarmLaunchModal
				open={launchingSwarm}
				projects={launchingSwarm ? launchProjects : []}
				agents={availableAgents}
				onClose={() => setLaunchingSwarm(false)}
				onLaunch={async (plan) => {
					await launchSwarm({ createWorkspace: onCreateWorkspace, start: onStart }, plan);
				}}
			/>
		</div>
	);
}
