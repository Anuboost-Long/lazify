import clsx from "clsx";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { monitorLabels } from "@/features/agents/components/monitor/monitor-labels";
import { translation } from "@/i18n/translation";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CaptionText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { ConfirmModal } from "@/shared/ui/modal/ConfirmModal";
import { reportFailure } from "@/shared/ui/toast/failure-toast";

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
import { isHiddenAssistant } from "../lib/swarm/swarm-leaders";
import { launchSwarm } from "../lib/swarm/swarm-plan";
import { AgentMonitorPanel } from "./AgentMonitorPanel";
import { AgentMonitorSlot } from "./AgentMonitorSlot";
import { MonitorModals } from "./monitor/MonitorModals";
import { MonitorProjects, MonitorTasks, monitorProjects } from "./monitor/MonitorNavigation";
import { SwarmLaunchModal } from "./monitor/SwarmLaunchModal";
import { LeaderContact } from "./swarm/LeaderContact";

const MONITOR_MIN_SLOTS = 6;

const COLUMN_CLASS: Record<MonitorColumns, string> = {
	auto: "grid-cols-1 md:grid-cols-2 2xl:grid-cols-3",
	1: "grid-cols-1",
	2: "grid-cols-1 md:grid-cols-2",
	3: "grid-cols-1 md:grid-cols-3",
};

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
	onClear: (runId: string) => void | Promise<void>;
	onSessionOpened?: (runId: string) => void;

	onSetSize: (runId: string, size: MonitorPanelSize) => void;
	onSetDimensions?: (runId: string, dimensions: MonitorPanelDimensions) => void;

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
	onSessionOpened,
	onSetSize,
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

	const [pickingLayout, setPickingLayout] = useState(false);

	const [sizingRunId, setSizingRunId] = useState<string | null>(null);
	const [renamingRunId, setRenamingRunId] = useState<string | null>(null);

	const [launchingSwarm, setLaunchingSwarm] = useState(false);
	const [closingPath, setClosingPath] = useState<string | null>(null);
	const { projectPath, activeWorkspace, contact, leaders, visiblePanels } = scope;
	const shownPanels = panels.filter((panel) => !isHiddenAssistant(panel.runId) || panel.exited);
	const choices = monitorProjects(projects, shownPanels);
	const closingPanels = shownPanels.filter((panel) => panel.projectPath === closingPath);
	// Sessions can all end behind the question; it must not come back for later ones.
	if (closingPath !== null && closingPanels.length === 0) setClosingPath(null);
	const project = choices.find((item) => item.projectPath === projectPath);
	const launchProjects = projectPath ? projects.filter((item) => item.projectPath === projectPath) : projects;
	const groups = new Map(workspaces.map((task) => [task.id, task]));

	const startPanel: typeof onStart = async (input) => {
		const runId = await onStart(input).catch(() => null);
		if (!runId) reportFailure(labels.startFailed, labels.startFailedDesc);
		return runId;
	};
	const closePanel = useCallback(
		async (runId: string) => {
			try {
				await onClear(runId);
			} catch {
				reportFailure(labels.closeFailed, labels.closeFailedDesc);
			}
		},
		[labels, onClear],
	);

	const openSizeChooser = useCallback((runId: string) => setSizingRunId(runId), []);
	const openRenameDialog = useCallback((runId: string) => setRenamingRunId(runId), []);
	const openSetup = useCallback(() => {
		restartSetup();
		setChoosing(true);
	}, [restartSetup]);

	const emptySlotNumbers = Array.from(
		{ length: Math.max(MONITOR_MIN_SLOTS - visiblePanels.length, 1) },
		(_, offset) => visiblePanels.length + offset + 1,
	);
	const sizingPanel = panels.find((panel) => panel.runId === sizingRunId) ?? null;
	const renamingPanel = panels.find((panel) => panel.runId === renamingRunId) ?? null;

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-bg">
			<MonitorProjects
				projects={choices}
				path={projectPath}
				select={onSelectWorkspace}
				onCloseAll={setClosingPath}
				panels={shownPanels}
				waitingRunIds={waitingRunIds}
				busyRunIds={busyRunIds}
			/>
			<div className="@container/toolbar flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-soft/50 px-3 py-1.5">
				<div className="flex min-w-0 flex-1 basis-20 items-center gap-2">
					<SmallText
						title={project?.projectPath ?? t(translation.Agents.LiveMonitor)}
						className="max-w-52 truncate font-semibold text-text!"
					>
						{project?.projectName ?? t(translation.Agents.LiveMonitor)}
					</SmallText>
					<CaptionText className="shrink-0 rounded-full bg-text/5 px-1.5 py-0.5 tabular-nums">
						{visiblePanels.length}
					</CaptionText>
				</div>

				<div className="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto py-0.5 [&>button]:pointer-coarse:min-h-11 [&>button]:focus-visible:outline-2 [&>button]:focus-visible:-outline-offset-2 [&>button]:focus-visible:outline-accent">
					<button
						type="button"
						onClick={openSetup}
						className="inline-flex min-h-8 shrink-0 items-center whitespace-nowrap gap-1.5 rounded-md bg-accent px-3 text-xs font-semibold text-bg hover:bg-accentHover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
					>
						<UiIcon name="plus" className="size-4" />
						{t(translation.Agents.MonitorAddPanel)}
					</button>
					<button
						type="button"
						onClick={() => setLaunchingSwarm(true)}
						className="inline-flex min-h-8 shrink-0 items-center whitespace-nowrap gap-1.5 rounded-md border border-border bg-bg px-2.5 text-xs font-medium text-text hover:border-accent/50 hover:bg-accent/10"
					>
						<UiIcon name="network" className="size-4" /> {labels.start}
					</button>
					{visiblePanels.length > 0 ? (
						<button
							type="button"
							className="inline-flex min-h-8 shrink-0 items-center whitespace-nowrap gap-1.5 rounded-md px-2 text-xs font-medium text-text hover:bg-text/5"
							onClick={() => {
								const template = gridRef.current && getComputedStyle(gridRef.current).gridTemplateColumns;
								onTidyUp(
									template ? template.split(" ").length : 1,
									visiblePanels.map((panel) => panel.runId),
								);
							}}
						>
							{t(translation.Agents.MonitorTidy)}
						</button>
					) : null}
					<button
						type="button"
						data-tour="monitor-layout"
						className="inline-flex min-h-8 shrink-0 items-center whitespace-nowrap gap-1.5 rounded-md px-2 text-xs font-medium text-text hover:bg-text/5"
						onClick={() => setPickingLayout(true)}
					>
						<UiIcon name="multi-window" className="size-4 text-muted" />
						{t(translation.Agents.MonitorLayout)}
					</button>
				</div>
				{visiblePanels.length > 0 ? (
					<div className="flex min-w-0 max-w-full overflow-x-auto py-1 @min-[50rem]/toolbar:ml-auto">{rail}</div>
				) : null}
			</div>

			{project && (
				<MonitorTasks
					key={project.projectPath}
					project={project}
					panels={shownPanels}
					waitingRunIds={waitingRunIds}
					busyRunIds={busyRunIds}
					workspaces={workspaces}
					active={activeWorkspace}
					select={onSelectWorkspace}
					remove={onRemoveWorkspace}
					create={onCreateWorkspace}
				/>
			)}
			{activeWorkspace?.leaderManaged && (
				<LeaderContact
					key={activeWorkspace.id + ":" + (contact?.runId ?? "")}
					workspace={activeWorkspace}
					panel={contact || undefined}
				/>
			)}
			<div className="flex min-h-0 flex-1">
				<div
					tabIndex={0}
					className="scroll-visible min-h-0 min-w-0 flex-1 overflow-y-auto pb-3 pr-3 pt-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:pb-4 [&::-webkit-scrollbar]:block [&::-webkit-scrollbar]:w-3"
				>
					<div
						ref={gridRef}
						className={clsx(
							"grid gap-3",
							visiblePanels.length === 0 ? "min-h-full grid-rows-1" : "auto-rows-88",
							COLUMN_CLASS[columns],
						)}
					>
						{visiblePanels.map((panel) => (
							<AgentMonitorPanel
								key={panel.id}
								panel={panel}
								leader={leaders.has(panel)}
								selected={panel.runId === targetRunId}
								waiting={waitingRunIds.includes(panel.runId)}
								busy={busyRunIds.has(panel.runId)}
								workspaceName={panel.workspaceId ? groups.get(panel.workspaceId)?.name : undefined}
								task={!!panel.workspaceId && groups.get(panel.workspaceId)?.kind === "task"}
								allowSpan={columns !== 1}
								onSelect={onSelectPanel}
								onPickSize={openSizeChooser}
								onRename={openRenameDialog}
								onClear={closePanel}
								onSessionOpened={onSessionOpened}
								dragging={draggingId === panel.runId}
								dropTarget={dropTargetId === panel.runId && draggingId !== panel.runId}
								onDragStart={startDrag}
							/>
						))}

						{visiblePanels.length === 0 ? (
							<AgentMonitorSlot invite onAdd={openSetup} />
						) : (
							emptySlotNumbers.map((slot) => (
								<AgentMonitorSlot key={slot} invite={false} index={slot} onAdd={openSetup} />
							))
						)}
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
					void startPanel({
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
					void startPanel({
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

			<ConfirmModal
				open={closingPanels.length > 0}
				title={t(translation.Agents.MonitorCloseProjectTitle)}
				description={t(translation.Agents.MonitorCloseProjectDesc, {
					panels: closingPanels.length,
					project: closingPanels[0]?.projectName || closingPath,
				})}
				confirmLabel={t(translation.Agents.MonitorCloseProject)}
				destructive
				onConfirm={() => {
					// A hidden assistant in this project would otherwise keep it selected with no button.
					if (closingPath === projectPath) onSelectWorkspace(null);
					for (const panel of closingPanels) void closePanel(panel.runId);
					setClosingPath(null);
				}}
				onCancel={() => setClosingPath(null)}
			/>

			<SwarmLaunchModal
				open={launchingSwarm}
				projects={launchingSwarm ? launchProjects : []}
				agents={availableAgents}
				onClose={() => setLaunchingSwarm(false)}
				onLaunch={async (plan) => {
					await launchSwarm({ createWorkspace: onCreateWorkspace, start: startPanel }, plan);
				}}
			/>
		</div>
	);
}
