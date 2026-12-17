import clsx from "clsx";
import { useEffect, useState } from "react";

import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";

import type { useMonitorPanels } from "../../hooks/use-monitor-panels";
import { canLead, leadLaunch, startSwarmServer, swarmServerState } from "../../lib/swarm/swarm-server";
import { AgentGlyph } from "../AgentGlyph";
import { leadableSessions, OpenSessionPicker } from "../swarm/OpenSessionPicker";

export function StartAssistant({
	projectPath,
	panels,
	start,
	promote,
	onStarted,
}: Readonly<{
	projectPath: string;
	panels: ReturnType<typeof useMonitorPanels>["panels"];
	start: ReturnType<typeof useMonitorPanels>["start"];
	promote: ReturnType<typeof useMonitorPanels>["promote"];
	onStarted: () => void;
}>) {
	const [agents, setAgents] = useState<AgentDescriptor[]>([]);
	const [chosenId, setChosenId] = useState("");
	const [sessionId, setSessionId] = useState("");
	const [starting, setStarting] = useState(false);
	const [failed, setFailed] = useState(false);
	const agent = agents.find((candidate) => candidate.id === chosenId) ?? agents[0];
	const sessions = leadableSessions(panels);
	const session = sessions.find((panel) => panel.runId === sessionId);

	useEffect(() => {
		let current = true;
		void globalThis.lazify.listAgents().then((list) => {
			if (current) setAgents(list.filter((candidate) => candidate.available && canLead(candidate.id)));
		});
		return () => {
			current = false;
		};
	}, []);

	async function startAssistant() {
		if ((!agent && !session) || starting) return;
		setStarting(true);
		setFailed(false);
		try {
			await startSwarmServer();
			if (swarmServerState().status !== "running") throw new Error("Swarm access did not start.");
			const id = session
				? await promote(session.runId, leadLaunch(session.sourceId))
				: await start({
						kind: "agent",
						sourceId: agent.id,
						projectPath,
						title: `${agent.label} assistant`,
						swarmLead: leadLaunch(agent.id),
					});
			if (id) onStarted();
			else setFailed(true);
		} catch {
			setFailed(true);
		} finally {
			setStarting(false);
		}
	}

	return (
		<div className="flex flex-col gap-3">
			<div>
				<p className="text-sm font-medium text-text">AI assistant</p>
				<p className="mt-1 text-xs leading-relaxed text-muted">
					Speak a task. This agent turns it into scoped work for your agent panels. You approve every start.
				</p>
			</div>
			<OpenSessionPicker
				sessions={sessions}
				chosenRunId={session?.runId ?? ""}
				onChoose={setSessionId}
				disabled={starting}
			/>
			{session ? null : agents.length ? (
				<div className="flex flex-col gap-2" role="group" aria-label="Assistant agent">
					{agents.map((candidate) => (
						<button
							key={candidate.id}
							type="button"
							aria-pressed={candidate.id === agent?.id}
							disabled={starting}
							onClick={() => setChosenId(candidate.id)}
							className={clsx(
								"flex min-h-11 items-center gap-3 rounded-xl border px-3 text-left text-sm text-text transition-colors",
								candidate.id === agent?.id
									? "border-accent/60 bg-accent/8"
									: "border-border bg-bg hover:border-accent/40",
								"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50",
							)}
						>
							<AgentGlyph agentId={candidate.id} image={candidate.image} className="h-5 w-5 shrink-0" />
							<span className="truncate">{candidate.label}</span>
						</button>
					))}
				</div>
			) : (
				<p className="text-xs text-muted">No installed agent can lead yet.</p>
			)}
			<button
				type="button"
				disabled={(!session && (!agent || !projectPath)) || starting}
				onClick={() => void startAssistant()}
				className={clsx(
					"min-h-11 rounded-xl bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-accentHover",
					"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50",
				)}
			>
				{starting
					? "Starting…"
					: session
						? "Make this session the assistant"
						: agent
							? `Start ${agent.label} assistant`
							: "Start assistant"}
			</button>
			{failed ? (
				<p role="alert" className="text-xs text-error">
					Could not start the assistant. Check Live Monitor and Swarm access.
				</p>
			) : null}
		</div>
	);
}
