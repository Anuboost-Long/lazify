import type { LaunchExtras } from "@/shared/lib/agents/launch-extras";

const SERVER_NAME = "lazify-atlas";
const TOKEN_VARIABLE = "LAZIFY_ATLAS_TOKEN";

/**
 * What a new Claude or Codex session is started with so it already has the atlas
 * tools: the server's address on the command line, the token in the environment
 * so it never shows in a process listing. Nothing is written to either tool's
 * own configuration. Other agents get nothing; the connect command still works for them.
 */
export function atlasLaunchExtras(agentId: string, address: { url: string; token: string }): LaunchExtras | null {
	const env = { [TOKEN_VARIABLE]: address.token };
	if (agentId === "claude")
		return {
			args: [
				"--mcp-config",
				JSON.stringify({
					mcpServers: {
						[SERVER_NAME]: {
							type: "http",
							url: address.url,
							headers: { Authorization: `Bearer \${${TOKEN_VARIABLE}}` },
						},
					},
				}),
			],
			env,
		};
	if (agentId === "codex")
		return {
			args: [
				"-c",
				`mcp_servers.${SERVER_NAME}.url=${JSON.stringify(address.url)}`,
				"-c",
				`mcp_servers.${SERVER_NAME}.bearer_token_env_var="${TOKEN_VARIABLE}"`,
			],
			env,
		};
	return null;
}
