import clsx from "clsx";

import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { MonitorPanel } from "../../hooks/use-monitor-panels";
import { AgentGlyph } from "../AgentGlyph";
import { OpenSessionPicker } from "./OpenSessionPicker";

const FIELD = "text-xs font-medium text-text";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function SwarmLeadForm({
	sessions,
	sessionId,
	onSession,
	agents,
	lead,
	onLead,
	folder,
	onChooseFolder,
	task,
	onTask,
	launching,
	failure,
	onLaunch,
}: Readonly<{
	sessions: readonly MonitorPanel[];
	sessionId: string;
	onSession: (runId: string) => void;
	agents: AgentDescriptor[];
	lead?: AgentDescriptor;
	onLead: (agentId: string) => void;
	folder?: SyncedWorkspaceProject;
	onChooseFolder: () => void;
	task: string;
	onTask: (task: string) => void;
	launching: boolean;
	failure: string | null;
	onLaunch: () => void;
}>) {
	return (
		<div className="flex flex-col gap-5">
			<OpenSessionPicker sessions={sessions} chosenRunId={sessionId} onChoose={onSession} disabled={launching} />

			<div className={clsx("flex flex-col gap-2", sessionId && "hidden")}>
				<span className={FIELD}>Lead agent</span>
				{agents.length ? (
					<div className="grid grid-cols-2 gap-2">
						{agents.map((agent) => {
							const chosen = agent.id === lead?.id;
							return (
								<button
									key={agent.id}
									type="button"
									aria-pressed={chosen}
									disabled={launching}
									onClick={() => onLead(agent.id)}
									className={clsx(
										"flex min-h-12 items-center gap-3 rounded-lg border px-3.5 text-left text-sm text-text",
										"transition-colors disabled:opacity-50",
										chosen ? "border-accent bg-bg" : "border-border bg-bg hover:border-accent/40",
										FOCUS,
									)}
								>
									<AgentGlyph agentId={agent.id} image={agent.image} className="h-5 w-5 shrink-0" />
									<span title={agent.label} className="min-w-0 flex-1 truncate">
										{agent.label}
									</span>
									{chosen ? <UiIcon name="check-circle" className="h-4 w-4 shrink-0 text-accent" /> : null}
								</button>
							);
						})}
					</div>
				) : (
					<p className="text-xs text-muted">No installed agent can lead a swarm yet.</p>
				)}
			</div>

			<div className={clsx("flex flex-col gap-2", sessionId && "hidden")}>
				<span id="swarm-lead-project" className={FIELD}>
					Working folder
				</span>
				<button
					type="button"
					aria-labelledby="swarm-lead-project"
					disabled={launching}
					onClick={onChooseFolder}
					className={clsx(
						"group flex min-h-14 items-center gap-3 rounded-lg border border-border bg-bg px-3.5 text-left",
						"transition-colors hover:border-accent/40 disabled:opacity-50",
						FOCUS,
					)}
				>
					<span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted group-hover:text-accent">
						<UiIcon name="folder" className="h-[18px] w-[18px]" />
					</span>
					{folder ? (
						<span title={folder.projectPath} className="min-w-0 flex-1">
							<span className="block truncate text-sm text-text">{folder.projectName}</span>
							<span className="block truncate text-[11px] text-muted">{folder.projectPath}</span>
						</span>
					) : (
						<span className="flex-1 text-sm text-muted">Choose a synced project</span>
					)}
					<span className="text-xs text-muted">{folder ? "Change" : "Choose"}</span>
				</button>
			</div>

			<div className="flex flex-col gap-2">
				<label htmlFor="leader-task" className={FIELD}>
					Task <span className="font-normal text-muted">(optional)</span>
				</label>
				<textarea
					id="leader-task"
					value={task}
					rows={3}
					disabled={launching}
					onChange={(event) => onTask(event.target.value)}
					placeholder="What should the leader delegate and report back?"
					className={clsx(
						"resize-none rounded-lg border border-border bg-bg p-3.5 text-sm text-text placeholder:text-muted",
						FOCUS,
					)}
				/>
			</div>

			<div className="flex flex-col gap-2">
				<button
					type="button"
					disabled={(!sessionId && (!folder || !lead)) || launching}
					onClick={onLaunch}
					className={clsx(
						"min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-accentHover",
						"disabled:opacity-50",
						FOCUS,
					)}
				>
					{launching
						? "Launching…"
						: sessionId
							? "Make this session the lead"
							: lead
								? `Launch ${lead.label} lead`
								: "Launch lead"}
				</button>
				{failure !== null ? (
					<p role="alert" className="text-xs text-error">
						Could not confirm launch. {failure || "Check Live Monitor and Swarm access."}
					</p>
				) : null}
				<p className="text-[11px] leading-relaxed text-muted">
					Lazify gives this session its own temporary access. Use a trusted folder: the lead can ask for swarms in any
					synced project, and you still approve every start.
				</p>
			</div>
		</div>
	);
}
