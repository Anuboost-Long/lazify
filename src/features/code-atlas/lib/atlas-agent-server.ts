import { startAgentServer, stopAgentServer } from "@/platform/agent-server";
import { setLaunchExtras } from "@/shared/lib/agents/launch-extras";

import { atlasLaunchExtras } from "./atlas-launch";
import { atlasMcpHandler, type AgentCall } from "./atlas-mcp";

export interface AgentServerState {
	status: "stopped" | "starting" | "running";
	/** The address an agent connects to, token included. Null while stopped. */
	url: string | null;
	error: string | null;
	/** The latest tool calls, newest first, so the user can see what agents did. */
	calls: AgentCall[];
}

const KEPT_CALLS = 50;

let state: AgentServerState = { status: "stopped", url: null, error: null, calls: [] };
const listeners = new Set<() => void>();

function update(patch: Partial<AgentServerState>) {
	state = { ...state, ...patch };
	for (const listener of listeners) listener();
}

export function subscribeAgentServer(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function agentServerState() {
	return state;
}

const newToken = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(18)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Starts serving the atlas to agents on this machine, behind a fresh token. */
export async function startAtlasServer() {
	if (state.status !== "stopped") return;
	update({ status: "starting", error: null });
	const token = newToken();
	const handler = atlasMcpHandler(token, (call) => update({ calls: [call, ...state.calls].slice(0, KEPT_CALLS) }));
	try {
		const port = await startAgentServer(handler);
		const address = `http://127.0.0.1:${port}/mcp`;
		setLaunchExtras("lazify-atlas", (agentId) => atlasLaunchExtras(agentId, { url: address, token }));
		update({ status: "running", url: `${address}?token=${token}` });
	} catch (error) {
		const message = (error as { message?: unknown } | null)?.message;
		update({ status: "stopped", url: null, error: typeof message === "string" ? message : "" });
	}
}

export async function stopAtlasServer() {
	if (state.status !== "running") return;
	setLaunchExtras("lazify-atlas", null);
	try {
		await stopAgentServer();
	} finally {
		update({ status: "stopped", url: null });
	}
}
