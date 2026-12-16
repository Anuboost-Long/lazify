import type { AgentServerHandler } from "@chain/sdk";

import { mountBridgeRoute, unmountBridgeRoute } from "./lint-bridge";

export type { AgentServerHandler, AgentServerRequest, AgentServerResponse } from "@chain/sdk";

const MCP_PATH = "/mcp";

/**
 * Answers `/mcp` (or another `path`, so two MCP servers can share it) on the app's one local server, reachable only from this
 * machine, and returns its port. The agent lint bridge uses the same server, so
 * starting one never stops the other.
 */
export async function startAgentServer(handler: AgentServerHandler, path = MCP_PATH): Promise<number> {
	const port = await mountBridgeRoute(path, handler);
	if (port === null) throw new Error("The local server could not be started.");
	return port;
}

export async function stopAgentServer(path = MCP_PATH): Promise<void> {
	unmountBridgeRoute(path);
}
