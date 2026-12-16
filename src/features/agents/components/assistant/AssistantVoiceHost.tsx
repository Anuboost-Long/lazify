import { createVoiceRecorder } from "@/platform/speech";

import type { MonitorWorkspace } from "../../hooks/monitor-session-registry";
import { useVoiceInput } from "../../hooks/use-voice-input";
import { sendWorkerInput } from "../../lib/swarm/swarm-input";
import { isCurrentLeader } from "../../lib/swarm/swarm-leaders";
import { hasMultipleWorkspaces, trackedSwarm } from "../../lib/swarm/swarm-runs";
import { AssistantVoice } from "./AssistantVoice";

async function sendToLeader(workspace: MonitorWorkspace, text: string) {
	const owner = trackedSwarm(workspace.id)?.leader;
	if (!owner || !isCurrentLeader(owner)) return "assistant-missing";
	const valid = () => isCurrentLeader(owner) && trackedSwarm(workspace.id)?.leader === owner;
	const context = hasMultipleWorkspaces(owner) ? `[Swarm workspaceId=${workspace.id}] ` : "";
	return (await sendWorkerInput(owner.runId, context + text.trim(), false, valid)) ? "sent" : "assistant-missing";
}

export function AssistantVoiceHost({ workspace }: Readonly<{ workspace: MonitorWorkspace }>) {
	const voice = useVoiceInput({
		recorder: () => createVoiceRecorder(),
		send: (text) => sendToLeader(workspace, text),
	});
	return (
		<div className="border-b border-border bg-soft px-3 py-2">
			<AssistantVoice {...voice} />
		</div>
	);
}
