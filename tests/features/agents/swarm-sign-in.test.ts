// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { sessionTools } from "@/features/agents/lib/assistant/sessions/session-tools";
import { taskTools } from "@/features/agents/lib/assistant/tasks/task-tools";
import type { SwarmAccount } from "@/features/agents/lib/swarm/swarm-accounts";
import { answerApproval, pendingApprovals, subscribeApprovals } from "@/features/agents/lib/swarm/swarm-approval";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

vi.mock("@/features/agents/lib/assistant/notices/agent-notices", () => ({ trackHandoff: vi.fn(), trackRead: vi.fn() }));

let stopAnswering: (() => void) | undefined;

afterEach(() => {
	stopAnswering?.();
	clearLeaders();
});

function setup(active: string, assistant: boolean) {
	const asked: unknown[] = [];
	stopAnswering = subscribeApprovals(() => {
		const next = pendingApprovals()[0];
		if (!next) return;
		asked.push(next.request);
		answerApproval(next.id, "approved");
	});

	const accounts: SwarmAccount[] = [
		{ id: "default", label: "Default", signIn: { codex: "signed_in" } },
		{ id: "out", label: "Out", signIn: { codex: "signed_out" } },
		{ id: "maybe", label: "Maybe", signIn: { codex: "unknown" } },
	].map((account) => ({ ...account, active: account.id === active }) as SwarmAccount);
	const port = {
		list: () => [{ runId: "r", sourceId: "codex", projectPath: "/a", title: "Work", exited: false }],
		start: vi.fn(async (_input: { accountId?: string }) => "new"),
		paste: vi.fn(),
	};
	const tasks = {
		get: async () => ({ id: "t", name: "Fix", projectPath: "/a", status: "doing" }),
		buildPrompt: vi.fn(async () => ({ prompt: "do it", presetId: null })),
		recordRun: vi.fn(),
	};
	const host = {
		leader: reserveLeader("key", "codex", assistant).bind("lead", "/a"),
		projects: () => [{ projectName: "Alpha", projectPath: "/a" }],
		agents: async () => [{ id: "codex", label: "Codex", available: true }],
		accounts: async () => accounts,
		sessions: () => port,
		tasks: () => tasks,
	} as unknown as SwarmHost;
	const run = (name: string, args: Record<string, unknown>) =>
		[...sessionTools, ...taskTools].find((tool) => tool.name === name)!.run(args, host);
	return { asked, port, tasks, run };
}

const LAUNCHES = [
	["agent_start", { project: "Alpha", agentId: "codex" }],
	["task_send", { taskId: "t", agentId: "codex" }],
] as const;

it.each(LAUNCHES)("%s refuses a signed-out account before anything happens", async (name, args) => {
	for (const assistant of [false, true]) {
		for (const [active, account] of [
			["default", "out"],
			["out", undefined],
		]) {
			const { asked, port, run } = setup(active!, assistant);
			await expect(run(name, { ...args, ...(account ? { account } : {}) })).rejects.toThrow(/Out.*codex.*Default/);
			expect(asked).toEqual([]);
			expect(port.start).not.toHaveBeenCalled();
			expect(port.paste).not.toHaveBeenCalled();
			stopAnswering?.();
			clearLeaders();
		}
	}
});

it.each(LAUNCHES)("%s accepts default, an unknown sign-in and the signed-in active one", async (name, args) => {
	for (const [active, account, expected] of [
		["out", "default", "default"],
		["out", "maybe", "maybe"],
		["default", undefined, "default"],
		["maybe", undefined, "maybe"],
		["none", undefined, undefined],
	]) {
		const { port, run } = setup(active!, false);
		await run(name, { ...args, ...(account ? { account } : {}) });
		expect(port.start.mock.calls[0]?.[0].accountId).toBe(expected);
		stopAnswering?.();
		clearLeaders();
	}
});

it("task_send to an open session isn't held back by the active account", async () => {
	const { port, run } = setup("out", false);
	await run("task_send", { taskId: "t", runId: "r" });
	expect(port.start).not.toHaveBeenCalled();
	expect(port.paste).toHaveBeenCalledWith("r", "do it");
});
