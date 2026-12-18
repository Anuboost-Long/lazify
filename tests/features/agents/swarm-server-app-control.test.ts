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
	leadLaunch,
	setSwarmHost,
	startSwarmServer,
	stopSwarmServer,
} from "@/features/agents/lib/swarm/swarm-server";

const project = { projectName: "Demo", projectPath: "/w/demo" };
const screens = vi.fn(() => [{ key: "demo", pattern: "/demo", params: [], tabs: ["overview"] }]);

beforeEach(() => {
	server.handlers.length = 0;
	screens.mockClear();
	globalThis.lazify = Object.fromEntries(
		["onPtyData", "onScriptStatus", "onSessionKilled", "onAgentAttention", "onAgentDone"].map((name) => [
			name,
			() => () => undefined,
		]),
	) as never;
	setSwarmHost({
		projects: () => [project] as never,
		agents: async () => [{ id: "codex", label: "Codex", available: true }] as never,
		appControl: () => ({ screens, navigate: vi.fn(), look: vi.fn(), screenshot: vi.fn(), act: vi.fn(), wait: vi.fn() }),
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

async function callTool(token: string, name: string, args: object = {}) {
	const response = await server.handlers[0]({
		method: "POST",
		path: "/swarm-mcp",
		headers: { Authorization: `Bearer ${token}` },
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name, arguments: args },
		}),
	});
	expect(response.status).toBe(200);
	return JSON.parse(response.body).result;
}

it("forwards app_screens to the host for an attached lead", async () => {
	await startSwarmServer();
	const launch = leadLaunch("codex");
	const token = launch().env.LAZIFY_SWARM_TOKEN;
	expect(launch.attach("lead", project.projectPath)?.runId).toBe("lead");

	const result = await callTool(token, "app_screens");
	expect(result.isError).toBe(false);
	expect(screens).toHaveBeenCalledOnce();
	expect(JSON.parse(result.content[0].text)).toEqual(screens.mock.results[0].value);
});

it("refuses app_screens with the shared bearer and no launched lead", async () => {
	await startSwarmServer();
	const token = claudeSwarmCommand(true, true).match(/Bearer (\S+?)"/)?.[1];
	expect(token).toBeTruthy();

	const result = await callTool(token!, "app_screens");
	expect(result.isError).toBe(true);
	expect(result.content[0].text).toContain("Only a live lead launched by Lazify");
	expect(screens).not.toHaveBeenCalled();
});

it("forwards the session and task ports to the assistant tools", async () => {
	const list = vi.fn(() => []);
	const tasks = vi.fn(async () => []);
	setSwarmHost({
		projects: () => [project] as never,
		agents: async () => [],
		sessions: () => ({ list }) as never,
		tasks: () => ({ list: tasks }) as never,
		launcher: { createWorkspace: (input) => ({ ...input, id: "w", createdAt: "now" }), start: async () => null },
		write: async () => true,
		stop: async () => undefined,
		release: async () => undefined,
	});
	await startSwarmServer();
	const launch = leadLaunch("codex");
	const token = launch().env.LAZIFY_SWARM_TOKEN;
	launch.attach("lead", project.projectPath);

	expect((await callTool(token, "agents_overview")).isError).toBe(false);
	expect(list).toHaveBeenCalled();
	expect((await callTool(token, "task_list")).isError).toBe(false);
	expect(tasks).toHaveBeenCalled();
});

it("hides the assistant tools from the shared bearer", async () => {
	await startSwarmServer();
	const token = claudeSwarmCommand(true, true).match(/Bearer (\S+?)"/)?.[1];
	const response = await server.handlers[0]({
		method: "POST",
		path: "/swarm-mcp",
		headers: { Authorization: `Bearer ${token}` },
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
	});
	const names: string[] = JSON.parse(response.body).result.tools.map((tool: { name: string }) => tool.name);
	expect(names).toContain("swarm_start");
	for (const hidden of ["app_click", "agents_overview", "agent_send", "task_send", "task_create"])
		expect(names).not.toContain(hidden);
});
