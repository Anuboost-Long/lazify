import clsx from "clsx";
import { useEffect, useState, useSyncExternalStore } from "react";

import { errorMessage } from "@/platform/error-message";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { BaseModal } from "@/shared/ui/modal/BaseModal";
import { ProjectPickerModal } from "@/shared/ui/project-picker/ProjectPickerModal";

import type { MonitorPanel, MonitorPanels } from "../../hooks/use-monitor-panels";
import { allowedSnapshotNow, subscribeAllowed } from "../../lib/swarm/swarm-approval";
import { canLead, leadLaunch, subscribeSwarmServer, swarmServerState } from "../../lib/swarm/swarm-server";
import { leadableSessions } from "./OpenSessionPicker";
import { SwarmAccessModal } from "./SwarmAccessModal";
import { SwarmLeadForm } from "./SwarmLeadForm";

const TAKE_THE_LEAD =
	"You now lead Lazify swarms: use swarm_start from the lazify-swarm tools when I ask for a swarm, not your own built-in subagents. If this restart interrupted your work, continue it now. Otherwise wait for my next message.";

/**
 * Lets a coding agent in another project start and follow a swarm here. Off
 * until the user starts it; every start or message still waits for approval,
 * and every call is listed.
 */
export function SwarmAccess({
	projects,
	panels,
	start,
	promote,
	refresh,
}: Readonly<{
	projects: SyncedWorkspaceProject[];
	panels: readonly MonitorPanel[];
	start: MonitorPanels["start"];
	promote: MonitorPanels["promote"];
	refresh: MonitorPanels["sync"];
}>) {
	const server = useSyncExternalStore(subscribeSwarmServer, swarmServerState);
	const allowed = useSyncExternalStore(subscribeAllowed, allowedSnapshotNow);
	const [open, setOpen] = useState(false);
	const [path, setPath] = useState("");
	const [task, setTask] = useState("");
	const [picking, setPicking] = useState(false);
	const [agents, setAgents] = useState<AgentDescriptor[]>([]);
	const [leadId, setLeadId] = useState("");
	const [sessionId, setSessionId] = useState("");
	const [launching, setLaunching] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const sessions = leadableSessions(panels);
	const session = sessions.find((panel) => panel.runId === sessionId);
	const selected = projects.find((project) => project.projectPath === path);
	const lead = agents.find((agent) => agent.id === leadId) ?? agents[0];
	const running = server.status === "running";

	useEffect(() => {
		if (open) void refresh();
	}, [open, refresh]);

	useEffect(() => {
		if (!open || !running) return;
		let current = true;
		void globalThis.lazify.listAgents().then((list) => {
			if (current) setAgents(list.filter((agent) => agent.available && canLead(agent.id)));
		});
		return () => {
			current = false;
		};
	}, [open, running]);

	async function launchLead() {
		if (launching || (!session && (!selected || !lead))) return;
		setLaunching(true);
		setFailure(null);
		try {
			const projectPath = session?.projectPath ?? selected?.projectPath ?? "";
			const instruction = task.trim()
				? `Lead this task using Lazify swarm tools in ${projectPath}. Assign scoped tasks, coordinate workers, read their results and give me one consolidated answer here. Request completion reports and publish the settled result with swarm_summary. Respect all approval decisions.\n\n${task.trim()}`
				: undefined;
			const id = session
				? await promote(session.runId, leadLaunch(session.sourceId), instruction ?? TAKE_THE_LEAD, setFailure)
				: await start({
						kind: "agent",
						sourceId: lead.id,
						projectPath,
						title: `${lead.label} swarm lead`,
						swarmLead: leadLaunch(lead.id),
						instruction,
					});
			if (id) {
				setTask("");
				setOpen(false);
			} else setFailure((current) => current ?? "");
		} catch (error) {
			setFailure(errorMessage(error, ""));
		} finally {
			setLaunching(false);
		}
	}

	return (
		<>
			<button
				type="button"
				aria-haspopup="dialog"
				onClick={() => setOpen(true)}
				className={clsx(
					"flex min-h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-soft px-2.5 text-xs text-text",
					"transition-colors hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent",
				)}
			>
				<span aria-hidden className={clsx("h-1.5 w-1.5 rounded-full", running ? "bg-success" : "ring-1 ring-muted")} />
				<span>Swarm access</span>
			</button>

			<BaseModal open={open} onClose={() => !picking && setOpen(false)}>
				{open ? (
					<SwarmAccessModal
						server={server}
						projects={projects}
						allowed={allowed}
						onClose={() => setOpen(false)}
						leadForm={
							<SwarmLeadForm
								sessions={sessions}
								sessionId={session?.runId ?? ""}
								onSession={setSessionId}
								agents={agents}
								lead={lead}
								onLead={setLeadId}
								folder={selected}
								onChooseFolder={() => setPicking(true)}
								task={task}
								onTask={setTask}
								launching={launching}
								failure={failure}
								onLaunch={() => void launchLead()}
							/>
						}
					/>
				) : null}
			</BaseModal>

			<ProjectPickerModal
				open={picking}
				projects={projects}
				selectedPath={path}
				title="Working folder"
				emptyMessage="Sync a project first."
				onSelect={setPath}
				onClose={() => setPicking(false)}
			/>
		</>
	);
}
