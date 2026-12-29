import { access, check, session, text } from "@/features/agents/lib/assistant/sessions/session-tools";
import { resolveAccount } from "@/features/agents/lib/swarm/swarm-accounts";
import { requestApproval } from "@/features/agents/lib/swarm/swarm-approval";
import { Refusal, type SwarmTool } from "@/features/agents/lib/swarm/swarm-tools";
import { agentRunAccount } from "@/platform/agents";
import { prepareHandoff } from "@/shared/lib/agents/handoff/handoff";

const string = { type: "string" };

export const handoffTool: SwarmTool = {
	name: "agent_handoff",
	description: "Continue a session on another account by name or id, optionally switching agents.",
	inputSchema: {
		type: "object",
		properties: { runId: string, toAccount: string, toAgent: string },
		required: ["runId", "toAccount"],
	},
	async run(args, host) {
		const { leader, port } = access(host);
		const { runId, sourceId, sessionId, projectPath, projectName, title } = session(port, args.runId);
		if (!sessionId) throw new Refusal("This session has no transcript yet.");
		const wanted = text(args.toAccount, "toAccount").trim();
		const toAgentId = args.toAgent === undefined ? sourceId : text(args.toAgent, "toAgent").trim();
		const [accounts, agents, fromAccountId] = await Promise.all([
			host.accounts?.() ?? [],
			host.agents(),
			agentRunAccount(runId),
		]);
		if (!fromAccountId) throw new Refusal("Cannot identify the source account.");
		if (!agents.some((a) => a.id === toAgentId && a.available))
			throw new Refusal("Agent unavailable. Choose one from swarm_agents.");
		const target = await resolveAccount(host, toAgentId, wanted, projectPath);
		if (!target) throw new Refusal("Unknown destination account.");
		const from = accounts.find((a) => a.id === fromAccountId)?.label ?? fromAccountId;
		check(leader);
		const answer = await requestApproval({
			kind: "app",
			projectPath,
			projectName,
			message: `Continue ${title} from ${from} to ${target.label} with ${toAgentId}`,
		});
		if (answer !== "approved") throw new Refusal(`Approval ${answer}. Nothing was copied or started.`, projectPath);
		check(leader);
		const result = await prepareHandoff({
			agentId: sourceId,
			sessionId,
			projectPath,
			fromAccountId,
			toAccountId: target.id,
			toAgentId,
		});
		const { agentId, accountId, method } = result;
		const next = await port.start({
			projectPath,
			agentId,
			accountId,
			title,
			...(result.method === "transcript" ? { resumeSessionId: result.sessionId } : {}),
		});
		if (!next) throw new Refusal("Agent failed to start. Check availability with swarm_agents.");
		if (result.method === "brief") {
			check(leader);
			void port.paste(next, result.prompt);
		}
		return { projectPath, result: { runId: next, method, agentId, accountId } };
	},
};
