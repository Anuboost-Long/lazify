// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { sessionTools } from "@/features/agents/lib/assistant/sessions/session-tools";
import { taskTools } from "@/features/agents/lib/assistant/tasks/task-tools";
import { answerApproval, pendingApprovals, subscribeApprovals } from "@/features/agents/lib/swarm/swarm-approval";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import { forgetRuns } from "@/features/agents/lib/swarm/swarm-runs";
import { swarmTools, type SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";
import { claudeFolderTrust } from "@/shared/lib/agents/folder-trust";

vi.mock("@/shared/terminal", () => ({ onRunReplaced: () => () => undefined }));
vi.mock("@/shared/lib/agents/folder-trust", () => ({ claudeFolderTrust: vi.fn() }));

const trust = vi.mocked(claudeFolderTrust);
let stopAnswering: () => void;
let asked: number;

beforeEach(() => {
	asked = 0;
	trust.mockReset();
	trust.mockImplementation(async (accountId) => (accountId === "ccgp" ? "untrusted" : "trusted"));
	stopAnswering = subscribeApprovals(() => {
		const next = pendingApprovals()[0];
		if (!next) return;
		asked++;
		answerApproval(next.id, "approved");
	});
});

afterEach(() => {
	stopAnswering();
	clearLeaders();
	forgetRuns();
	localStorage.clear();
});

function setup(activeId = "default") {
	const launch = vi.fn(async ({ title }: { title: string }) => `run-${title}`);
	const createWorkspace = vi.fn((input: object) => ({ ...input, id: "s", createdAt: "now" }));
	const port = {
		list: () => [
			{ runId: "r", sessionId: "id", sourceId: "claude", projectPath: "/w/a b", title: "Fix", exited: false },
		],
		start: vi.fn(async (_input: { accountId?: string }) => "new"),
		paste: vi.fn(),
	};
	const tasks = {
		get: async () => ({ id: "t", name: "Fix", projectPath: "/w/a b", status: "doing" }),
		buildPrompt: async () => ({ prompt: "do it", presetId: null }),
		recordRun: vi.fn(),
	};
	const host = {
		leader: reserveLeader("key", "claude", true).bind("lead", "/w/a b"),
		projects: () => [{ projectName: "Demo", projectPath: "/w/a b" }],
		agents: async () => ["claude", "codex"].map((id) => ({ id, label: id, available: true })),
		accounts: async () =>
			[
				{ id: "default", label: "Default" },
				{ id: "ccgp", label: "CCGP" },
			].map((account) => ({ ...account, active: account.id === activeId })),
		launcher: { start: launch, createWorkspace },
		sessions: () => port,
		tasks: () => tasks,
	} as unknown as SwarmHost;
	const run = (name: string, args: Record<string, unknown>) =>
		[...swarmTools, ...sessionTools, ...taskTools].find((tool) => tool.name === name)!.run(args, host);
	return { launch, createWorkspace, port, tasks, run };
}

const swarm = (extra: object = {}, worker: object = {}) => ({
	project: "Demo",
	operation: "Op",
	objective: "Goal",
	agentId: "claude",
	workers: [
		{ name: "A", scope: "a", kind: "logic" },
		{ name: "B", scope: "b", kind: "other", ...worker },
	],
	...extra,
});

it.each([
	["the swarm's account", "default", swarm({ account: "CCGP" })],
	["one worker's account", "default", swarm({}, { account: "ccgp" })],
	["the active account", "ccgp", swarm()],
])("refuses a Claude worker when %s hasn't trusted the folder, before anyone is asked", async (_case, active, args) => {
	const { run, launch, createWorkspace } = setup(active);
	await expect(run("swarm_start", args)).rejects.toThrow(/CCGP.*trust.*Demo/s);
	expect(trust).toHaveBeenCalledWith("ccgp", "/w/a b");
	expect(asked).toBe(0);
	expect(createWorkspace).not.toHaveBeenCalled();
	expect(launch).not.toHaveBeenCalled();
});

it.each(["trusted", "unknown"] as const)("starts when the folder's trust is %s", async (answer) => {
	trust.mockResolvedValue(answer);
	const { run, launch } = setup();
	await run("swarm_start", swarm({ account: "ccgp" }));
	expect(launch).toHaveBeenCalledTimes(2);
});

it("starts when trust can't be read, and never asks it for Codex", async () => {
	trust.mockRejectedValue(new Error("no permission"));
	const { run, launch } = setup();
	await run("swarm_start", swarm({ account: "ccgp" }));
	expect(launch).toHaveBeenCalledTimes(2);

	trust.mockClear();
	await run("agent_start", { project: "Demo", agentId: "codex", account: "ccgp", prompt: "hello" });
	expect(trust).not.toHaveBeenCalled();
});

it.each([
	["agent_start", { project: "Demo", agentId: "claude", account: "ccgp", prompt: "fix it" }],
	["task_send", { taskId: "t", agentId: "claude", account: "ccgp" }],
] as const)("%s refuses an untrusted folder before a prompt could be typed", async (name, args) => {
	const { run, port, tasks } = setup();
	await expect(run(name, args)).rejects.toThrow(/CCGP.*trust/s);
	expect(port.start).not.toHaveBeenCalled();
	expect(port.paste).not.toHaveBeenCalled();
	expect(tasks.recordRun).not.toHaveBeenCalled();
});

it("agent_start without a prompt still opens the session, so the user can answer the trust question", async () => {
	const { run, port } = setup();
	await run("agent_start", { project: "Demo", agentId: "claude", account: "ccgp" });
	expect(port.start).toHaveBeenCalledTimes(1);
	expect(port.paste).not.toHaveBeenCalled();
});
