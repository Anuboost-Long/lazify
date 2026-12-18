import type { AgentServerRequest, AgentServerResponse } from "@/platform/agent-server";

import { atlasTools, sessionIndex } from "./atlas-agent-tools";
import { atlasSession } from "./atlas-session";

const PROTOCOL_VERSION = "2024-11-05";
const SERVER_INFO = { name: "lazify-code-atlas", version: "0.1.0" };

type JsonRpcId = number | string;
interface JsonRpcRequest {
	jsonrpc: "2.0";
	id?: JsonRpcId;
	method: string;
	params?: Record<string, unknown>;
}

export interface AgentCall {
	at: number;
	tool: string;
	outcome: "done" | "refused" | "failed";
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

const messageOf = (error: unknown) => {
	const message = (error as { message?: unknown } | null)?.message;
	return typeof message === "string" ? message : "The tool failed.";
};

/**
 * Lazify's Code Atlas as an MCP server for coding agents: the same map the user
 * sees, read through `atlas_*` tools, plus notes and journeys an agent may add
 * once the user allows edits. Every request must carry the session's token.
 */
export function atlasMcpHandler(token: string, onCall: (call: AgentCall) => void) {
	const callTool = (params: Record<string, unknown> | undefined) => {
		const tool = atlasTools.find((candidate) => candidate.name === params?.name);
		if (!tool) return toolText(`Unknown tool: ${typeof params?.name === "string" ? params.name : "(no name)"}`, true);
		const log = (outcome: AgentCall["outcome"], detail?: string) =>
			onCall({ at: Date.now(), tool: tool.name, outcome, detail });
		const index = sessionIndex();
		if (!index) {
			log("refused", "No project open");
			return toolText("Code Atlas has no project open. Ask the user to open one in Lazify's Code Atlas.", true);
		}
		if (tool.edits && !atlasSession().agentsMayEdit) {
			log("refused", "Edits not allowed");
			return toolText(
				"The user hasn't allowed agents to edit the map. Describe what you'd add in your reply instead; they can allow edits in Code Atlas.",
				true,
			);
		}
		try {
			const result = tool.execute((params?.arguments as Record<string, unknown> | undefined) ?? {}, index);
			log("done");
			return toolText(result);
		} catch (error) {
			log("failed", messageOf(error));
			return toolText(messageOf(error), true);
		}
	};

	const dispatch = (method: string, params: Record<string, unknown> | undefined) => {
		switch (method) {
			case "initialize":
				return { protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: SERVER_INFO };
			case "tools/list":
				return { tools: atlasTools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
			case "tools/call":
				return callTool(params);
			default:
				throw new Error(`Unknown method: ${method}`);
		}
	};

	const answer = answerWith(token, dispatch);
	return (request: AgentServerRequest): Promise<AgentServerResponse> => Promise.resolve(answer(request));
}

/** MCP's Streamable HTTP transport in its simplest form: one POST per message, one JSON reply. */
function answerWith(token: string, dispatch: (method: string, params: Record<string, unknown> | undefined) => unknown) {
	return (request: AgentServerRequest): AgentServerResponse => {
		const bearer = Object.entries(request.headers)
			.find(([name]) => name.toLowerCase() === "authorization")?.[1]
			.replace(/^Bearer\s+/i, "");
		const given = bearer ?? new URL(request.path, "http://localhost").searchParams.get("token");
		if (given !== token)
			return json(401, { error: "Missing or wrong token. Copy the address from Lazify's Code Atlas." });
		if (request.method !== "POST") return json(405, { error: "POST a JSON-RPC message." });

		let rpc: JsonRpcRequest;
		try {
			rpc = JSON.parse(request.body) as JsonRpcRequest;
		} catch {
			return rpcError(null, -32700, "The request body isn't valid JSON.");
		}
		if (rpc.id === undefined) return { status: 202, body: "" };
		try {
			return reply(rpc.id, dispatch(rpc.method, rpc.params));
		} catch (error) {
			return rpcError(rpc.id, -32000, messageOf(error));
		}
	};
}
