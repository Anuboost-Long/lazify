import type { AgentServerRequest, AgentServerResponse } from "@/platform/agent-server";
import { markStage } from "@/shared/lib/agents/assistant-timing";

import { handoffTool } from "../assistant/handoff/handoff-tool";
import { monitorTools } from "../assistant/monitor/monitor-tools";
import { assistantSayTool } from "../assistant/say/assistant-say";
import { sessionTools } from "../assistant/sessions/session-tools";
import { taskTools } from "../assistant/tasks/task-tools";
import { appTools } from "./app-tools";
import { SWARM_GUIDE } from "./swarm-guide";
import { callerFor, type Leader } from "./swarm-leaders";
import { Refusal, swarmTools as swarmOnlyTools, type SwarmHost } from "./swarm-tools";

const assistantTools = [...appTools, ...sessionTools, ...monitorTools, handoffTool, ...taskTools, assistantSayTool];
const swarmTools = [...swarmOnlyTools, ...assistantTools];
const leadOnly = new Set<string>(["swarm_summary", ...assistantTools.map((tool) => tool.name)]);

const PROTOCOL_VERSION = "2024-11-05";
const SERVER_INFO = { name: "lazify-swarm", version: "0.1.0" };
const GUIDE_PROMPT = "swarm_lead_guide";

type JsonRpcId = number | string;
interface JsonRpcRequest {
	jsonrpc: "2.0";
	id?: JsonRpcId;
	method: string;
	params?: Record<string, unknown>;
}

export interface SwarmCall {
	at: number;
	tool: string;
	outcome: "done" | "refused" | "failed";
	project?: string;
	detail?: string;
}

const json = (status: number, body: unknown): AgentServerResponse => ({
	status,
	headers: { "content-type": "application/json" },
	body: JSON.stringify(body),
});
const reply = (id: JsonRpcId, result: unknown) => json(200, { jsonrpc: "2.0", id, result });
const rpcError = (id: JsonRpcId | null, code: number, message: string) =>
	json(200, { jsonrpc: "2.0", id, error: { code, message } });
const toolText = (value: unknown, isError = false) => ({
	content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
	isError,
});

const GENERIC_FAILURE = "The swarm tool failed. Check that Lazify is open and try again.";

/**
 * Lazify's swarm launcher and monitor as an MCP server for a lead coding agent.
 * Separate from Code Atlas's server: it can start sessions, so it has its own
 * token and every start or message waits for the user.
 */
export function swarmMcpHandler(token: string, host: SwarmHost, onCall: (call: SwarmCall) => void) {
	const callTool = async (params: Record<string, unknown> | undefined, leader?: Leader) => {
		const tool = swarmTools.find((candidate) => candidate.name === params?.name);
		if (!tool) return toolText(`Unknown tool: ${typeof params?.name === "string" ? params.name : "(no name)"}`, true);
		const args = (params?.arguments ?? {}) as Record<string, unknown>;
		const project = typeof args.project === "string" ? args.project : undefined;
		const log = (outcome: SwarmCall["outcome"], projectPath = project, detail?: string) =>
			onCall({ at: Date.now(), tool: tool.name, outcome, project: projectPath, detail });
		if (leader?.assistant) markStage("tool-call", tool.name);
		try {
			const { result, projectPath, image } = await tool.run(args, { ...host, leader });
			log("done", projectPath);
			const text = toolText(result);
			return image ? { ...text, content: [{ type: "image", ...image }, ...text.content] } : text;
		} catch (error) {
			if (error instanceof Refusal) {
				log("refused", error.projectPath, error.message);
				return toolText(error.message, true);
			}
			log("failed", undefined, "Unexpected error");
			return toolText(GENERIC_FAILURE, true);
		}
	};

	const dispatch = async (
		method: string,
		params: Record<string, unknown> | undefined,
		leader?: Leader,
		localLaunch = false,
	): Promise<unknown> => {
		switch (method) {
			case "initialize":
				return {
					protocolVersion: PROTOCOL_VERSION,
					capabilities: { tools: {}, prompts: {} },
					serverInfo: SERVER_INFO,
					instructions: SWARM_GUIDE,
				};
			case "ping":
				return {};
			case "tools/list":
				return {
					tools: swarmTools
						.filter((tool) => localLaunch || !leadOnly.has(tool.name))
						.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
				};
			case "tools/call":
				return callTool(params, leader);
			case "prompts/list":
				return { prompts: [{ name: GUIDE_PROMPT, description: "How to split work across a Lazify swarm." }] };
			case "prompts/get":
				if (params?.name !== GUIDE_PROMPT) throw new Error("Unknown prompt.");
				return { messages: [{ role: "user", content: { type: "text", text: SWARM_GUIDE } }] };
			default:
				throw new Error(`Unknown method: ${method}`);
		}
	};

	return async (request: AgentServerRequest): Promise<AgentServerResponse> => {
		const headers = Object.entries(request.headers).filter(([name]) => name.toLowerCase() === "authorization");
		const query = new URL(request.path, "http://localhost").searchParams.getAll("token");
		if (headers.length + query.length > 1) return json(401, { error: "Ambiguous authorization" });
		const bearer = headers[0]?.[1].replace(/^Bearer\s+/i, "");
		const given = bearer ?? query[0];
		const leader = bearer && bearer !== token ? callerFor(bearer) : undefined;
		if (given !== token && leader === undefined)
			return json(401, { error: "Missing or wrong token. Copy the command from Lazify's Swarm access." });
		if (request.method !== "POST") return json(405, { error: "POST a JSON-RPC message." });

		let rpc: JsonRpcRequest;
		try {
			rpc = JSON.parse(request.body) as JsonRpcRequest;
		} catch {
			return rpcError(null, -32700, "The request body isn't valid JSON.");
		}
		if (typeof rpc !== "object" || rpc === null || Array.isArray(rpc))
			return rpcError(null, -32600, "Send one JSON-RPC request object.");
		if (rpc.id === undefined) return { status: 202, body: "" };
		try {
			if (leader === null && rpc.method === "tools/call") return json(403, { error: "Launch not bound" });
			return reply(rpc.id, await dispatch(rpc.method, rpc.params, leader ?? undefined, leader !== undefined));
		} catch (error) {
			return rpcError(rpc.id, -32000, error instanceof Error ? error.message : GENERIC_FAILURE);
		}
	};
}
