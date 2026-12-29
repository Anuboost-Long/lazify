// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
	handlers: [] as ((request: {
		method: string;
		path: string;
		headers: Record<string, string>;
		body: string;
	}) => Promise<{
		status: number;
		body: string;
	}>)[],
}));

vi.mock("@/platform/agent-server", () => ({
	startAgentServer: vi.fn(async (handler: (typeof server.handlers)[number]) => {
		server.handlers.push(handler);
		return 8899;
	}),
	stopAgentServer: vi.fn(async () => undefined),
}));

import { forgetRuns } from "@/features/agents/lib/swarm/swarm-runs";
import {
	claudeSwarmCommand,
	setSwarmHost,
	startSwarmServer,
	stopSwarmServer,
	swarmServerState,
} from "@/features/agents/lib/swarm/swarm-server";

const project = { projectName: "Demo", projectPath: "/w/demo" };

beforeEach(() => {
	server.handlers.length = 0;
	globalThis.lazify = Object.fromEntries(
		["onPtyData", "onScriptStatus", "onSessionKilled", "onAgentAttention", "onAgentDone"].map((name) => [
			name,
			() => () => undefined,
		]),
	) as never;
	setSwarmHost({
		projects: () => [project] as never,
		agents: async () => [{ id: "codex", label: "Codex", available: true }] as never,
		accounts: async () => [
			{ id: "ccgp", label: "CCGP", active: true, signIn: { codex: "signed_out" } },
			{ id: "work", label: "Work", signIn: { codex: "signed_in" } },
		],
		launcher: { createWorkspace: (input) => ({ ...input, id: "w", createdAt: "now" }), start: async () => null },
		write: async () => true,
		stop: async () => undefined,
		release: async () => undefined,
	});
});

afterEach(async () => {
	forgetRuns();
	await stopSwarmServer();
	setSwarmHost(null);
});

async function connect() {
	await startSwarmServer();
	expect(swarmServerState().status).toBe("running");
	const token = claudeSwarmCommand(true, true).match(/Bearer (\S+?)"/)?.[1];

	return async (name: string, args: object = {}) => {
		const response = await server.handlers[0]({
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: `Bearer ${token}` },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
		});
		return JSON.parse(response.body).result.content[0].text as string;
	};
}

const startUnder = (account?: string) => ({
	project: "Demo",
	operation: "Check",
	objective: "Check",
	agentId: "codex",
	account,
	workers: [{ name: "A", scope: "a.md", kind: "other" }],
});

it("gives the tools the app's accounts, so a named account is recognised", async () => {
	const call = await connect();

	expect(await call("swarm_start", startUnder("nobody"))).toContain("Available: CCGP, Work");
});

it("passes the active flag and sign-in states through to the tools", async () => {
	const call = await connect();

	expect(JSON.parse(await call("swarm_accounts"))).toEqual([
		{ id: "ccgp", label: "CCGP", active: true, signIn: { codex: "signed_out" } },
		{ id: "work", label: "Work", active: false, signIn: { codex: "signed_in" } },
	]);
	expect(await call("swarm_start", startUnder())).toMatch(/CCGP.*isn't signed in for codex.*Work/);
});
