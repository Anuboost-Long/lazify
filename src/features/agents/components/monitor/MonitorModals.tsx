import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

import type { MonitorColumns, MonitorPanel, MonitorPanelSize } from "../../hooks/use-monitor-panels";
import { AgentPickerModal } from "../agent-picker";
import { AgentMonitorLayoutModal } from "../AgentMonitorLayoutModal";
import { AgentMonitorRenameModal } from "../AgentMonitorRenameModal";
import { AgentMonitorSetupModal } from "../AgentMonitorSetupModal";
import { AgentMonitorSizeModal } from "../AgentMonitorSizeModal";

export interface MonitorModalsProps {
	projects: SyncedWorkspaceProject[];
	renamingPanel: MonitorPanel | null;
	onRename: (runId: string, title: string) => void;
	onCloseRename: () => void;
	sizingPanel: MonitorPanel | null;
	onSetSize: (runId: string, size: MonitorPanelSize) => void;
	onCloseSize: () => void;
	pickingLayout: boolean;
	columns: MonitorColumns;
	onColumnsChange: (columns: MonitorColumns) => void;
	onCloseLayout: () => void;
	setupKey: number;
	choosing: boolean;
	onCloseChoosing: () => void;
	onPickScript: (project: SyncedWorkspaceProject, scriptName: string) => void;
	onPickAgentRoute: (project: SyncedWorkspaceProject) => void;
	agentProject: SyncedWorkspaceProject | null;
	availableAgents: AgentDescriptor[];
	onSelectAgent: (agentId: string, resumeSessionId?: string) => void;
	onCloseAgentPicker: () => void;
	onBackFromAgentPicker: () => void;
	onCreateAgent: (input: { label: string; command: string; image?: string }) => Promise<void>;
	onDeleteAgent: (agentId: string) => Promise<void>;
}

export function MonitorModals({
	projects,
	renamingPanel,
	onRename,
	onCloseRename,
	sizingPanel,
	onSetSize,
	onCloseSize,
	pickingLayout,
	columns,
	onColumnsChange,
	onCloseLayout,
	setupKey,
	choosing,
	onCloseChoosing,
	onPickScript,
	onPickAgentRoute,
	agentProject,
	availableAgents,
	onSelectAgent,
	onCloseAgentPicker,
	onBackFromAgentPicker,
	onCreateAgent,
	onDeleteAgent,
}: Readonly<MonitorModalsProps>) {
	return (
		<>
			<AgentMonitorRenameModal panel={renamingPanel} onRename={onRename} onClose={onCloseRename} />

			<AgentMonitorSizeModal
				panelLabel={sizingPanel?.displayName ?? null}
				current={sizingPanel?.size ?? "default"}
				onSelect={(size) => {
					if (sizingPanel) onSetSize(sizingPanel.runId, size);
				}}
				onClose={onCloseSize}
			/>

			<AgentMonitorLayoutModal
				open={pickingLayout}
				columns={columns}
				onSelect={onColumnsChange}
				onClose={onCloseLayout}
			/>

			<AgentMonitorSetupModal
				key={setupKey}
				open={choosing || agentProject !== null}
				projects={projects}
				onClose={agentProject ? onCloseAgentPicker : onCloseChoosing}
				onPickScript={onPickScript}
				onPickAgentRoute={onPickAgentRoute}
				onBackFromAgentRoute={onBackFromAgentPicker}
				agentPicker={
					agentProject ? (
						<AgentPickerModal
							open
							agents={availableAgents}
							projectPath={agentProject.projectPath}
							onSelect={onSelectAgent}
							onClose={onCloseAgentPicker}
							onCreate={onCreateAgent}
							onDelete={onDeleteAgent}
							embedded
						/>
					) : null
				}
			/>
		</>
	);
}
