import { useEffect, useState } from "react";

import { appDataPath, createFolder } from "@/platform/folders";
import { listAgentAccounts } from "@/shared/lib/agents/accounts-store";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import { claudeFolderTrust, trustClaudeFolder } from "@/shared/lib/agents/folder-trust";

import type { useMonitorPanels } from "../../hooks/use-monitor-panels";
import { assistantBrief } from "../../lib/assistant/assistant-brief";
import { assistantSettings } from "../../lib/assistant/assistant-settings";
import { canLead, leadLaunch, startSwarmServer, swarmServerState } from "../../lib/swarm/swarm-server";
import { leadableSessions } from "../swarm/OpenSessionPicker";

type Monitor = ReturnType<typeof useMonitorPanels>;

export const ASSISTANT_FOLDER = "assistant";

export function useStartAssistant({ panels, start, promote }: Monitor) {
	const [agents, setAgents] = useState<AgentDescriptor[]>([]);
	const [chosenId, setChosenId] = useState(() => assistantSettings().agent);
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
			const projectPath = `${await appDataPath()}/${ASSISTANT_FOLDER}`;
			await createFolder(projectPath);
			const { accounts, activeId } = await listAgentAccounts();
			const chosenAccountId = assistantSettings().accountId;
			const accountId = accounts.some((account) => account.id === chosenAccountId) ? chosenAccountId : undefined;
			if (!session && agent.id === "claude" && !trustedByUser) {
				const trustAccountId = accountId ?? activeId;
				if ((await claudeFolderTrust(trustAccountId, projectPath)) === "untrusted") {
					await trustClaudeFolder(trustAccountId, projectPath).catch(() => undefined);
					if ((await claudeFolderTrust(trustAccountId, projectPath)) === "untrusted") {
						setUntrusted(true);
						return;
					}
				}
			}
			await startSwarmServer();
			if (swarmServerState().status !== "running") throw new Error("Swarm access did not start.");
			const id = session
				? await promote(session.runId, leadLaunch(session.sourceId, true), assistantBrief(assistantSettings()))
				: await start({
						kind: "agent",
						sourceId: agent.id,
						projectPath,
						accountId,
						title: `${agent.label} assistant`,
						swarmLead: leadLaunch(agent.id, true, trustedByUser),
						instruction: agent.id === "claude" ? undefined : assistantBrief(assistantSettings()),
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
		canStart: (session !== undefined || agent !== undefined) && !starting,
	};
}
