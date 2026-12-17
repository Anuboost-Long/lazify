// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import type { Task, TaskAgentRunInput } from "@/shared/lib/tasks/types";

import { answerApproval, pendingApprovals, setProjectAllowed, declineAllApprovals } from "../../swarm/swarm-approval";
import { reserveLeader, revokeLeader } from "../../swarm/swarm-leaders";
import { Refusal, type SwarmHost } from "../../swarm/swarm-tools";
import type { TaskPort, SessionPort, SessionInfo } from "../ports";
import { taskTools } from "./task-tools";

afterEach(() => {
	revokeLeader("lead");
	declineAllApprovals();
	setProjectAllowed("/a", false);
});

function setup() {
	const project = { projectName: "Alpha", projectPath: "/a" };
	const input = {
		projectPath: "/a",
		name: "Fix",
		description: "bug",
		requirements: ["check"],
		notes: "note",
		presetId: "p",
		priority: "normal",
		deadline: null,
	} as const;
	const task: Task = {
		...input,
		requirements: ["check"],
		id: "t",
		createdAt: "2026",
		updatedAt: "2026",
		sortOrder: 1,
		status: "todo",
		completedAt: null,
	};
	const session: SessionInfo = { ...project, runId: "r", sourceId: "codex", title: "Work", exited: false };
	const sessions: SessionPort = {
		list: () => [session],
		paste: vi.fn(),
		start: vi.fn(async () => "new"),
		write: vi.fn(),
		backlog: vi.fn(),
	};
	const history = (data: TaskAgentRunInput) => ({
		...data,
		id: "h",
		status: "sent" as const,
		startedAt: "now",
		completedAt: null,
	});
	const tasks: TaskPort = {
		list: async () => [{ ...task, id: "old", createdAt: "2025" }, task, { ...task, status: "done", id: "done" }],
		get: async (id) => (id === "t" ? task : null),
		create: vi.fn(async () => task),
		update: vi.fn(async () => true),
		setStatus: vi.fn(async () => true),
		buildPrompt: async () => ({ prompt: "exact\ntext", presetId: "p" }),
		recordRun: vi.fn(async (data: TaskAgentRunInput) => history(data)),
		runs: async () => [
			history({ taskId: "t", agentRunId: "r", agentLabel: "Codex", presetId: "p", generatedPrompt: "secret" }),
		],
	};
	const host = {
		leader: reserveLeader("key", "codex").bind("lead", "/a"),
		projects: () => [project],
		agents: async () => [{ id: "codex", label: "Codex", available: true }],
		accounts: async () => [{ id: "x", label: "Work" }],
		sessions: () => sessions,
		tasks: () => tasks,
	} as unknown as SwarmHost;
	const call = async (name: string, args: Record<string, unknown>) =>
		(await taskTools.find((t) => t.name === "task_" + name)!.run(args, host)).result;
	return { call, tasks, sessions, session, host, input };
}
const target = { taskId: "t", runId: "r" };

it("validates fields before creating a todo", async () => {
	const { call, tasks } = setup();
	const args = { project: "alpha", name: "Fix" };
	for (const invalid of [
		{ name: " " },
		{ name: "a".repeat(201) },
		{ deadline: "2026-02-29" },
		{ requirements: Array(21).fill("x") },
		{ requirements: ["x".repeat(301)] },
		{ priority: "urgent" },
		{ project: "missing" },
	])
		await expect(call("create", { ...args, ...invalid })).rejects.toThrow(Refusal);
	expect(tasks.create).not.toHaveBeenCalled();
	await call("create", args);
	expect(tasks.create).toHaveBeenCalledWith({
		projectPath: "/a",
		name: "Fix",
		description: "",
		notes: "",
		requirements: [],
		presetId: null,
		deadline: null,
		priority: "normal",
	});
});
it("merges edits into a full input and changes status separately", async () => {
	const { call, tasks, input } = setup();
	await call("update", { taskId: "t", priority: "high" });
	expect(tasks.update).toHaveBeenCalledWith("t", { ...input, priority: "high" });
	await expect(call("status", { taskId: "t", status: "pending" })).rejects.toThrow(Refusal);
	await call("status", { taskId: "t", status: "done" });
	expect(tasks.setStatus).toHaveBeenCalledWith("t", "done");
});
it("filters and sorts compact lists and exposes details on request", async () => {
	const { call } = setup();
	const rows = await call("list", { project: "Alpha", status: "todo" });
	expect(rows).toMatchObject([{ id: "t", requirementCount: 1 }, { id: "old" }]);
	expect(rows).not.toEqual(expect.arrayContaining([expect.objectContaining({ description: "bug" })]));
	expect(await call("list", { taskId: "t" })).toMatchObject([{ description: "bug" }]);
	expect(await call("runs", { taskId: "t" })).toEqual([
		{ agent: "Codex", runId: "r", startedAt: "now", completedAt: null, status: "sent" },
	]);
	expect(await call("runs", { taskId: "t", includePrompt: true })).toMatchObject([{ prompt: "secret" }]);
});
it.each([true, false])("sends and records the exact prompt, existing session %s", async (existing) => {
	const { call, tasks, sessions } = setup();
	setProjectAllowed("/a", true);
	const runId = existing ? "r" : "new";
	expect(await call("send", existing ? target : { taskId: "t", agentId: "codex", account: "work" })).toEqual({
		runId,
		status: "doing",
	});
	if (existing) expect(sessions.start).not.toHaveBeenCalled();
	else expect(sessions.start).toHaveBeenCalledWith({ agentId: "codex", accountId: "x", projectPath: "/a" });
	expect(sessions.paste).toHaveBeenCalledWith(runId, "exact\ntext");
	expect(tasks.recordRun).toHaveBeenCalledWith({
		taskId: "t",
		agentRunId: runId,
		agentLabel: "Codex",
		generatedPrompt: "exact\ntext",
		presetId: "p",
	});
	expect(tasks.setStatus).toHaveBeenCalledWith("t", "doing");
});
it("rejects another project and non-leads", async () => {
	const { call, session, host } = setup();
	session.projectPath = "/b";
	await expect(call("send", target)).rejects.toThrow(/same project/);
	host.leader = undefined;
	for (const tool of taskTools) await expect(tool.run({}, host)).rejects.toThrow(/live lead/);
});
it.each(["decline", "exit", "revoke"])("does nothing on %s during approval", async (action) => {
	const { call, session, tasks, sessions } = setup();
	const pending = call("send", action === "decline" ? { taskId: "t", agentId: "codex" } : target);
	await vi.waitFor(() => expect(pendingApprovals()).toHaveLength(1));
	const { id, request } = pendingApprovals()[0];
	expect(request).toMatchObject({ kind: "app", projectPath: "/a", message: 'Send task "Fix" to Codex in Alpha' });
	if (action === "exit") session.exited = true;
	if (action === "revoke") revokeLeader("lead");
	answerApproval(id, action === "decline" ? "declined" : "approved");
	await expect(pending).rejects.toThrow(action === "decline" ? /Nothing was sent/ : Refusal);
	for (const fn of [sessions.start, sessions.paste, tasks.recordRun, tasks.setStatus])
		expect(fn).not.toHaveBeenCalled();
});
