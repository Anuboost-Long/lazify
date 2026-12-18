// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppControl } from "@/features/agents/lib/app-control/controller";
import { appTools } from "@/features/agents/lib/swarm/app-tools";
import { reserveLeader, revokeLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import { swarmMcpHandler } from "@/features/agents/lib/swarm/swarm-mcp";
import { Refusal, type SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

const token = "server-token";
const bearer = "launch-key";
const run = "lead-run";

function setup() {
	const leader = reserveLeader(bearer, "codex").bind(run, "/w/demo")!;
	const fake = {
		screens: vi.fn(() => []),
		look: vi.fn(() => ({ text: "Home" })),
		navigate: vi.fn<AppControl["navigate"]>(),
		act: vi.fn<AppControl["act"]>().mockResolvedValue({ outcome: "ok", text: "Updated" }),
		wait: vi.fn<AppControl["wait"]>().mockResolvedValue({ text: "Ready" }),
	};
	const host: SwarmHost = {
		projects: () => [],
		agents: async () => [],
		accounts: async () => [],
		launcher: { createWorkspace: vi.fn(), start: vi.fn() },
		write: vi.fn(),
		stop: vi.fn(),
		release: vi.fn(),
		appControl: () => fake,
	};
	const log = vi.fn();
	const handle = swarmMcpHandler(token, host, log);
	async function rpc(key: string, method: string, params?: object) {
		const response = await handle({
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: `Bearer ${key}` },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
		});
		return { status: response.status, result: JSON.parse(response.body).result };
	}
	async function call(name: string, args: object = {}, key = bearer) {
		const { status, result } = await rpc(key, "tools/call", { name, arguments: args });
		expect(status).toBe(200);
		expect(log).toHaveBeenLastCalledWith(
			expect.objectContaining({
				tool: name,
				outcome: result.isError ? "refused" : "done",
			}),
		);
		return { isError: result.isError, text: result.content[0].text };
	}
	return { fake, host, leader, rpc, call };
}

afterEach(() => revokeLeader(run));

describe("app tools over swarm MCP", () => {
	it("only lists app tools for a launched lead", async () => {
		const { rpc } = setup();
		async function names(key: string) {
			const { result } = await rpc(key, "tools/list");
			return result.tools.map((tool: { name: string }) => tool.name).filter((name: string) => name.startsWith("app_"));
		}
		expect(await names(token)).toEqual([]);
		expect((await names(bearer)).sort()).toEqual([
			"app_click",
			"app_close_panel",
			"app_navigate",
			"app_open_settings",
			"app_open_tasks",
			"app_screens",
			"app_scroll",
			"app_select",
			"app_snapshot",
			"app_toggle_fullscreen",
			"app_type",
			"app_wait",
		]);
	});

	it("refuses a direct call with the plain server token", async () => {
		const { call, fake } = setup();
		expect(await call("app_snapshot", {}, token)).toEqual({
			isError: true,
			text: expect.stringContaining("live lead"),
		});
		expect(fake.look).not.toHaveBeenCalled();
	});

	it("rejects both a revoked bearer and a retained leader object", async () => {
		const { rpc, fake, host, leader } = setup();
		revokeLeader(run);
		expect((await rpc(bearer, "tools/call", { name: "app_snapshot" })).status).toBe(401);
		const snapshot = appTools.find((tool) => tool.name === "app_snapshot")!;
		await expect(snapshot.run({}, { ...host, leader })).rejects.toThrow(Refusal);
		expect(fake.look).not.toHaveBeenCalled();
	});

	it("reports an unavailable screen without app control", async () => {
		const { host, call } = setup();
		delete host.appControl;
		expect(await call("app_snapshot")).toEqual({ isError: true, text: "Lazify's screen isn't available right now." });
	});

	it("includes valid screens in a navigation refusal", async () => {
		const { call, fake } = setup();
		fake.navigate.mockResolvedValue({
			ok: false,
			error: "unknown_screen",
			message: "Unknown screen.",
			valid: ["home", "settings"],
		});
		expect(await call("app_navigate", { route: "missing" })).toEqual({
			isError: true,
			text: "Unknown screen. Valid: home, settings.",
		});
		expect(fake.navigate).toHaveBeenCalledWith({ route: "missing" });
	});

	it.each([
		["app_click", {}, { kind: "click" }],
		["app_type", { text: " hello " }, { kind: "type", text: " hello " }],
		["app_select", { value: "dark" }, { kind: "select", value: "dark" }],
		["app_scroll", { direction: "down" }, { kind: "scroll", direction: "down" }],
		["app_scroll", { direction: "up" }, { kind: "scroll", direction: "up" }],
	] as const)("dispatches %s with %j", async (name, args, action) => {
		const { call, fake } = setup();
		expect((await call(name, { ref: "e3", ...args })).isError).toBe(false);
		expect(fake.act.mock.calls).toEqual([["e3", action]]);
	});

	it("refuses invalid scroll directions before acting", async () => {
		const { call, fake } = setup();
		expect(await call("app_scroll", { ref: "e3", direction: "left" })).toEqual({
			isError: true,
			text: '"direction" must be "up" or "down".',
		});
		expect(fake.act).not.toHaveBeenCalled();
	});

	it("passes milliseconds to wait", async () => {
		const { call, fake } = setup();
		expect((await call("app_wait", { ms: 325 })).isError).toBe(false);
		expect(fake.wait.mock.calls).toEqual([[325]]);
	});
});
