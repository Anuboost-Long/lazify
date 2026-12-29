// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { monitorTools } from "@/features/agents/lib/assistant/monitor/monitor-tools";
import { sessionTools } from "@/features/agents/lib/assistant/sessions/session-tools";
import { taskTools } from "@/features/agents/lib/assistant/tasks/task-tools";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

vi.mock("@/features/agents/lib/assistant/notices/agent-notices", () => ({ trackHandoff: vi.fn(), trackRead: vi.fn() }));

afterEach(clearLeaders);

function setup() {
	const session = (runId: string) => ({
		runId,
		sourceId: "codex",
		projectPath: "/a",
		projectName: "Alpha",
		title: runId,
		exited: false,
	});
	const port = {
		list: () => [session("broken"), session("fine")],
		backlog: async (runId: string) => {
			if (runId === "broken") throw new Error("terminal gone");
			return "Do you want to proceed?\r\n";
		},
		paste: vi.fn(async (_runId: string, _text: string) => true),
		start: vi.fn(async () => "new"),
	};
	const tasks = {
		list: async () => [],
		get: async () => ({ id: "t", name: "Fix", projectPath: "/a", status: "todo" }),
		buildPrompt: async () => ({ prompt: "do it", presetId: null }),
		recordRun: vi.fn(),
		setStatus: vi.fn(async () => true),
	};
	const host = {
		leader: reserveLeader("key", "claude", true).bind("lead", "/a"),
		projects: () => [{ projectName: "Alpha", projectPath: "/a" }],
		agents: async () => [{ id: "codex", label: "Codex", available: true }],
		sessions: () => port,
		tasks: () => tasks,
	} as unknown as SwarmHost;
	const run = (name: string, args: Record<string, unknown> = {}) =>
		[...sessionTools, ...monitorTools, ...taskTools].find((tool) => tool.name === name)!.run(args, host);
	return { port, tasks, run };
}

it("still lists the other sessions when one session's output can't be read", async () => {
	const { run } = setup();
	const overview = (await run("agents_overview")).result as { sessions: { runId: string }[] }[];
	expect(overview[0].sessions.map((session) => session.runId)).toEqual(["broken", "fine"]);
	expect((await run("agents_attention")).result).toMatchObject({
		total: 2,
		attention: [{ runId: "fine", reason: "waiting-for-input" }],
	});
});

it("task_send to an open session doesn't record a run or move the task when nothing was typed", async () => {
	const { run, port, tasks } = setup();
	port.paste.mockResolvedValue(false);
	await expect(run("task_send", { taskId: "t", runId: "fine" })).rejects.toThrow(/wasn't sent/);
	expect(tasks.recordRun).not.toHaveBeenCalled();
	expect(tasks.setStatus).not.toHaveBeenCalled();
});

it("task_send to a new session doesn't wait for the agent to be ready", async () => {
	const { run, port, tasks } = setup();
	port.paste.mockReturnValue(new Promise(() => undefined));
	await run("task_send", { taskId: "t", agentId: "codex" });
	expect(tasks.recordRun).toHaveBeenCalledTimes(1);
});
