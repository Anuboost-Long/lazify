import clsx from "clsx";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { CopyButton } from "@/shared/ui/CopyButton";
import { ProjectPickerModal } from "@/shared/ui/project-picker/ProjectPickerModal";
import { SegmentedTabs } from "@/shared/ui/SegmentedTabs";
import { Switch } from "@/shared/ui/Switch";

import { allowedSnapshotNow, setProjectAllowed, subscribeAllowed } from "../../lib/swarm/swarm-approval";
import {
	canLead,
	claudeSwarmCommand,
	leadLaunch,
	startSwarmServer,
	stopSwarmServer,
	subscribeSwarmServer,
	swarmServerState,
} from "../../lib/swarm/swarm-server";

const OUTCOME_CLASS = { done: "text-success", refused: "text-warning", failed: "text-error" } as const;
const OUTCOME_LABEL = { done: "Done", refused: "Refused", failed: "Failed" } as const;

const time = (at: number) =>
	new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/**
 * Lets a coding agent in another project start and follow a swarm here. Off
 * until the user starts it; every start or message still waits for approval,
 * and every call is listed.
 */
export function SwarmAccess({
	projects,
	start,
}: Readonly<{
	projects: SyncedWorkspaceProject[];
	start: ReturnType<typeof import("@/features/agents/hooks/use-monitor-panels").useMonitorPanels>["start"];
}>) {
	const server = useSyncExternalStore(subscribeSwarmServer, swarmServerState);
	const allowed = useSyncExternalStore(subscribeAllowed, allowedSnapshotNow);
	const [open, setOpen] = useState(false);
	const [path, setPath] = useState("");
	const [picking, setPicking] = useState(false);
	const [agents, setAgents] = useState<AgentDescriptor[]>([]);
	const [leadId, setLeadId] = useState("");
	const [task, setTask] = useState("");
	const [launching, setLaunching] = useState(false);
	const [failed, setFailed] = useState(false);
	const selected = projects.find((project) => project.projectPath === path);
	const lead = agents.find((agent) => agent.id === leadId) ?? agents[0];

	async function launchLead() {
		if (!selected || !lead || launching) return;
		setLaunching(true);
		setFailed(false);
		try {
			const id = await start({
				kind: "agent",
				sourceId: lead.id,
				projectPath: selected.projectPath,
				title: `${lead.label} swarm lead`,
				swarmLead: leadLaunch(lead.id),
				instruction: task.trim()
					? `Lead this task using Lazify swarm tools in ${selected.projectPath}. Assign scoped tasks, coordinate workers, read their results and give me one consolidated answer here. Request completion reports and publish the settled result with swarm_summary. Respect all approval decisions.\n\n${task.trim()}`
					: undefined,
			});
			if (id) {
				setTask("");
				setOpen(false);
			} else setFailed(true);
		} catch {
			setFailed(true);
		} finally {
			setLaunching(false);
		}
	}

	const root = useRef<HTMLDivElement>(null);
	const running = server.status === "running";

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

	useEffect(() => {
		if (!open || picking) return;
		const close = (event: PointerEvent | KeyboardEvent) => {
			if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node))
				setOpen(false);
		};
		globalThis.addEventListener("pointerdown", close);
		globalThis.addEventListener("keydown", close);
		return () => {
			globalThis.removeEventListener("pointerdown", close);
			globalThis.removeEventListener("keydown", close);
		};
	}, [open, picking]);

	return (
		<div ref={root} className="relative">
			<button
				type="button"
				aria-expanded={open}
				aria-haspopup="true"
				onClick={() => setOpen((shown) => !shown)}
				className={clsx(
					"flex h-7 items-center gap-1.5 rounded-full border border-border bg-soft px-2.5 text-xs text-text",
					"transition-colors hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent",
				)}
			>
				<span aria-hidden className={clsx("h-1.5 w-1.5 rounded-full", running ? "bg-success" : "bg-muted/50")} />
				Swarm access
			</button>

			{open ? (
				<div className="absolute right-0 top-9 z-40 flex max-h-[75vh] w-96 overflow-y-auto flex-col gap-3 rounded-xl border border-border bg-soft p-4 shadow-panel">
					<div>
						<p className="text-sm font-semibold text-text">Swarm access</p>
						<p className="mt-1 text-xs leading-relaxed text-muted">
							Lets a coding agent in another project start a swarm here, follow its workers and read what they wrote.
							You approve every start and every message.
						</p>
					</div>

					<button
						type="button"
						disabled={server.status === "starting" || server.status === "stopping"}
						onClick={() => void (running ? stopSwarmServer() : startSwarmServer())}
						className={clsx(
							"rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50",
							"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
							running ? "border border-border text-text hover:bg-text/5" : "bg-accent text-white hover:bg-accentHover",
						)}
					>
						{running ? "Stop swarm access" : "Start swarm access"}
					</button>
					{server.error !== null && !running ? (
						<p className="text-xs text-error">Swarm access didn't start. {server.error}</p>
					) : null}

					{running && (
						<div className="flex flex-col gap-3 border-t border-border pt-3 text-xs">
							<p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Start a lead</p>
							{agents.length ? (
								<SegmentedTabs
									tabs={agents.map((agent) => ({ id: agent.id, label: agent.label }))}
									active={lead.id}
									onSelect={setLeadId}
								/>
							) : (
								<p className="text-muted">No installed agent can lead a swarm yet.</p>
							)}
							<div className="flex flex-col gap-1.5">
								<span id="swarm-lead-project" className="font-medium text-text">
									Working folder
								</span>
								<button
									type="button"
									aria-labelledby="swarm-lead-project"
									disabled={launching}
									onClick={() => setPicking(true)}
									className={clsx(
										"flex min-h-10 items-center gap-2 rounded-lg border border-border bg-bg px-3 text-left",
										"transition-colors hover:border-accent/50 disabled:opacity-50",
										"focus-visible:outline-2 focus-visible:outline-accent",
									)}
								>
									{selected ? (
										<span className="min-w-0 flex-1">
											<span className="block truncate text-text">{selected.projectName}</span>
											<span className="block truncate text-[11px] text-muted">{selected.projectPath}</span>
										</span>
									) : (
										<span className="flex-1 text-muted">Choose a synced project</span>
									)}
									<span className="text-muted">{selected ? "Change" : "Choose"}</span>
								</button>
							</div>
							<div className="flex flex-col gap-1.5">
								<label htmlFor="leader-task" className="font-medium text-text">
									Task <span className="font-normal text-muted">(optional)</span>
								</label>
								<textarea
									id="leader-task"
									value={task}
									rows={3}
									disabled={launching}
									onChange={(e) => setTask(e.target.value)}
									className="resize-none rounded-lg border border-border bg-bg p-3 text-text placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
									placeholder="What should the leader delegate and report back?"
								/>
							</div>
							<button
								type="button"
								disabled={!selected || !lead || launching}
								onClick={() => void launchLead()}
								className={clsx(
									"rounded-lg bg-accent px-3 py-2 font-semibold text-white transition-colors hover:bg-accentHover",
									"disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
								)}
							>
								{launching ? "Launching…" : lead ? `Launch ${lead.label} lead` : "Launch lead"}
							</button>
							<p className="text-[11px] leading-relaxed text-muted">
								Lazify gives this session its own temporary access. Use a trusted folder: the lead can ask for swarms in
								any synced project, and you still approve every start.
							</p>
							{failed && (
								<p role="alert" className="text-error">
									Could not confirm launch. Check Live Monitor and Swarm access.
								</p>
							)}
						</div>
					)}

					{running ? (
						<details className="group flex flex-col gap-2 border-t border-border pt-3">
							<summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted focus-visible:outline-2 focus-visible:outline-accent">
								Connect an agent from another terminal
							</summary>
							<div className="mt-2 flex flex-col gap-2">
								<div className="flex items-start gap-2">
									<code className="min-w-0 flex-1 break-all rounded-md bg-bg px-2 py-1.5 font-mono text-[11px] text-text">
										{claudeSwarmCommand(false)}
									</code>
									<CopyButton value={() => claudeSwarmCommand(false, true)} label="Copy" copiedLabel="Copied" />
								</div>
								<p className="text-[11px] leading-relaxed text-muted">
									Claude Code, one session. Nothing is saved; it ends with that session.
								</p>
								<div className="flex items-start gap-2">
									<code className="min-w-0 flex-1 break-all rounded-md bg-bg px-2 py-1.5 font-mono text-[11px] text-text">
										{claudeSwarmCommand(true)}
									</code>
									<CopyButton value={() => claudeSwarmCommand(true, true)} label="Copy" copiedLabel="Copied" />
								</div>
								<p className="text-[11px] leading-relaxed text-muted">
									Saved in your Claude Code config until you run claude mcp remove lazify-swarm.
								</p>
							</div>
						</details>
					) : null}

					<div className="border-t border-border pt-3">
						<p className="text-xs font-medium text-text">Allow without asking</p>
						<p className="pb-1.5 text-[11px] text-muted">Per project. Off means every start and message asks you.</p>
						<ul className="flex max-h-32 flex-col gap-1.5 overflow-y-auto">
							{projects.map((project) => (
								<li key={project.projectPath} className="flex items-center gap-3">
									<span className="min-w-0 flex-1 truncate text-xs text-text">{project.projectName}</span>
									<Switch
										checked={allowed.includes(project.projectPath)}
										label={`Allow swarms in ${project.projectName} without asking`}
										onChange={(next) => setProjectAllowed(project.projectPath, next)}
									/>
								</li>
							))}
						</ul>
					</div>

					{server.calls.length ? (
						<div className="border-t border-border pt-3">
							<p className="pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">Activity</p>
							<ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
								{server.calls.map((call) => (
									<li key={`${call.at}:${call.tool}`} className="flex items-baseline gap-2 text-[11px]">
										<span className="tabular-nums text-muted">{time(call.at)}</span>
										<span className="min-w-0 flex-1 truncate font-mono text-text">
											{call.tool}
											{call.project ? <span className="text-muted"> · {call.project.split("/").pop()}</span> : null}
										</span>
										<span className={OUTCOME_CLASS[call.outcome]} title={call.detail}>
											{OUTCOME_LABEL[call.outcome]}
										</span>
									</li>
								))}
							</ul>
						</div>
					) : null}
				</div>
			) : null}

			<ProjectPickerModal
				open={picking}
				projects={projects}
				selectedPath={path}
				title="Codex lead working folder"
				emptyMessage="Sync a project first."
				onSelect={setPath}
				onClose={() => setPicking(false)}
			/>
		</div>
	);
}
