import type { AgentServerHandler } from "@chain/sdk";

import { mountBridgeRoute, unmountBridgeRoute } from "./lint-bridge";

export type { AgentServerHandler, AgentServerRequest, AgentServerResponse } from "@chain/sdk";

const MCP_PATH = "/mcp";

/**
 * Answers `/mcp` on the app's one local server, reachable only from this
 * machine, and returns its port. The agent lint bridge uses the same server, so
 * starting one never stops the other.
 */
export async function startAgentServer(handler: AgentServerHandler): Promise<number> {
	const port = await mountBridgeRoute(MCP_PATH, handler);
	if (port === null) throw new Error("The local server could not be started.");
	return port;
}

export async function stopAgentServer(): Promise<void> {
	unmountBridgeRoute(MCP_PATH);
}
