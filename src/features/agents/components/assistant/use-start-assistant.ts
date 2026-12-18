import { useEffect, useState } from "react";

import { listAgentAccounts } from "@/shared/lib/agents/accounts-store";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import { claudeFolderTrust } from "@/shared/lib/agents/folder-trust";

import type { useMonitorPanels } from "../../hooks/use-monitor-panels";
import { ASSISTANT_BRIEF } from "../../lib/assistant/assistant-brief";
import { canLead, leadLaunch, startSwarmServer, swarmServerState } from "../../lib/swarm/swarm-server";
import { leadableSessions } from "../swarm/OpenSessionPicker";

type Monitor = ReturnType<typeof useMonitorPanels>;

export function useStartAssistant(projectPath: string, { panels, start, promote }: Monitor) {
	const [agents, setAgents] = useState<AgentDescriptor[]>([]);
	const [chosenId, setChosenId] = useState("");
	const [sessionId, setSessionId] = useState("");
	const [starting, setStarting] = useState(false);
	const [failed, setFailed] = useState(false);
	const [untrusted, setUntrusted] = useState(false);
	const sessions = leadableSessions(panels);
	const session = sessions.find((panel) => panel.runId === sessionId);
	const agent = agents.find((candidate) => candidate.id === chosenId) ?? agents[0];

	useEffect(() => {
		let current = true;
		void globalThis.lazify.listAgents().then((list) => {
			if (current) setAgents(list.filter((candidate) => candidate.available && canLead(candidate.id)));
		});
		return () => {
			current = false;
		};
	}, []);

	const chooseAgent = (id: string) => {
		setChosenId(id);
		setSessionId("");
	};

	async function startAssistant(trustedByUser = false) {
		if ((!agent && !session) || starting) return;
		setStarting(true);
		setFailed(false);
		setUntrusted(false);
		try {
			if (!session && agent.id === "claude" && !trustedByUser) {
				const { activeId } = await listAgentAccounts();
				if ((await claudeFolderTrust(activeId, projectPath)) === "untrusted") {
					setUntrusted(true);
					return;
				}
			}
			await startSwarmServer();
			if (swarmServerState().status !== "running") throw new Error("Swarm access did not start.");
			const id = session
				? await promote(session.runId, leadLaunch(session.sourceId, true), ASSISTANT_BRIEF)
				: await start({
						kind: "agent",
						sourceId: agent.id,
						projectPath,
						title: `${agent.label} assistant`,
						swarmLead: leadLaunch(agent.id, true, trustedByUser),
						instruction: agent.id === "claude" ? undefined : ASSISTANT_BRIEF,
					});
			if (!id) setFailed(true);
		} catch {
			setFailed(true);
		} finally {
			setStarting(false);
		}
	}

	return {
		agents,
		agent,
		sessions,
		session,
		chooseAgent,
		chooseSession: setSessionId,
		startAssistant: () => startAssistant(),
		confirmTrust: () => startAssistant(true),
		untrusted,
		dismissTrust: () => setUntrusted(false),
		starting,
		failed,
		canStart: (session !== undefined || (agent !== undefined && projectPath !== "")) && !starting,
	};
}
