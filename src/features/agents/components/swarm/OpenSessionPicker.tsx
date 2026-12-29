import clsx from "clsx";

import UiIcon from "@/shared/ui/icons/UiIcon";

import type { MonitorPanel } from "../../hooks/use-monitor-panels";
import { leaderFor } from "../../lib/swarm/swarm-leaders";
import { canLead } from "../../lib/swarm/swarm-server";
import { AgentGlyph } from "../AgentGlyph";

const lostLead = (panel: MonitorPanel) => panel.swarmRole === "leader" && !leaderFor(panel.runId);

export function leadableSessions(panels: readonly MonitorPanel[]) {
	const agents = panels.filter((panel) => panel.kind === "agent" && !panel.exited);
	return agents.filter(
		(panel) =>
			canLead(panel.sourceId) &&
			!panel.workspaceId &&
			(!panel.swarmRole || lostLead(panel)) &&
			panel.sessionId !== undefined &&
			!agents.some((other) => other.runId !== panel.runId && other.sessionId === panel.sessionId),
	);
}

export function OpenSessionPicker({
	sessions,
	chosenRunId,
	onChoose,
	disabled,
}: Readonly<{
	sessions: readonly MonitorPanel[];
	chosenRunId: string;
	onChoose: (runId: string) => void;
	disabled: boolean;
}>) {
	if (!sessions.length) return null;
	return (
		<div className="flex flex-col gap-2" role="group" aria-label="Lead session">
			<span className="text-xs font-medium text-text">Lead session</span>
			<div className="flex flex-col gap-2">
				{[undefined, ...sessions].map((session) => {
					const runId = session?.runId ?? "";
					const chosen = runId === chosenRunId;
					return (
						<button
							key={runId || "new"}
							type="button"
							aria-pressed={chosen}
							disabled={disabled}
							onClick={() => onChoose(runId)}
							className={clsx(
								"flex min-h-11 items-center gap-3 rounded-xl border px-3.5 text-left text-sm text-text",
								"transition-colors disabled:opacity-50",
								chosen ? "border-accent/60 bg-accent/8" : "border-border bg-bg hover:border-accent/40",
								"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
							)}
						>
							{session ? (
								<AgentGlyph agentId={session.sourceId} className="h-5 w-5 shrink-0" />
							) : (
								<UiIcon name="plus" className="h-5 w-5 shrink-0 text-muted" />
							)}
							<span
								title={session ? `${session.displayName} — ${session.projectPath}` : undefined}
								className="min-w-0 flex-1"
							>
								<span className="block truncate">{session ? session.displayName : "New session"}</span>
								{session ? (
									<span className="block truncate text-[11px] text-muted">
										{session.projectName}
										{lostLead(session) ? " · Led a swarm before the app reloaded" : ""}
									</span>
								) : null}
							</span>
							{chosen ? <UiIcon name="check-circle" className="h-4 w-4 shrink-0 text-accent" /> : null}
						</button>
					);
				})}
			</div>
			{chosenRunId ? (
				<p className="text-[11px] leading-relaxed text-muted">
					This session restarts in place with its conversation resumed. It keeps its panel; its other MCP servers are
					not loaded while it leads.
				</p>
			) : null}
		</div>
	);
}
