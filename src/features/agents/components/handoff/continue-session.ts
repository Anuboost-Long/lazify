import { openAgentTerminal } from "@/platform/agents";
import { prepareHandoff, type HandoffInput } from "@/shared/lib/agents/handoff/handoff";
import { pasteIntoTerminal } from "@/shared/lib/terminal-paste";

export async function continueSession(input: HandoffInput) {
	const result = await prepareHandoff(input);
	const { runId } = await openAgentTerminal(
		result.agentId,
		input.projectPath,
		120,
		30,
		result.method === "transcript" ? result.sessionId : undefined,
		false,
		result.accountId,
	);
	if (result.method === "brief") pasteIntoTerminal(runId, result.prompt);
	return { method: result.method, runId };
}
