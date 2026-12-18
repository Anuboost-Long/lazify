// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { answerApproval, declineAllApprovals, pendingApprovals, setProjectAllowed } from "../../swarm/swarm-approval";
import { clearLeaders, reserveLeader } from "../../swarm/swarm-leaders";
import { Refusal, type SwarmHost } from "../../swarm/swarm-tools";
import { trackHandoff } from "../notices/agent-notices";
import type { SessionInfo, SessionPort } from "../ports";
import { sessionTools } from "./session-tools";

vi.mock("../notices/agent-notices", () => ({ trackHandoff: vi.fn() }));

afterEach(() => {
	declineAllApprovals();
	setProjectAllowed("/a", false);
	clearLeaders();
	vi.clearAllMocks();
});

function setup() {
	const project = { projectName: "Alpha", projectPath: "/a" };
	const item: SessionInfo = { ...project, runId: "r", sourceId: "codex", title: "Fix", exited: false };
	const port = {
		list: () => [item],
		backlog: vi.fn(async () => "\x1b[31mhello\x1b[0m\r\nDB_PASSWORD=private\r\nghp_abcdefghijklmnop\r\n❯"),
		write: vi.fn(async () => true),
		start: vi.fn(async () => "new"),
		paste: vi.fn(),
	} satisfies SessionPort;
	const host = {
		leader: reserveLeader("key", "codex").bind("lead", "/a"),
		projects: () => [project, { projectName: "Beta", projectPath: "/b" }],
		sessions: () => port,
		tasks: () => ({ list: async (path: string) => (path === "/a" ? [{ status: "doing" }] : []) }),
		agents: async () => [{ id: "codex", label: "Codex", available: true }],
		accounts: async () => [{ id: "acct", label: "Work" }],
	} as unknown as SwarmHost;
	const run = async (name: string, args = {}) =>
		(await sessionTools.find((t) => t.name === name)!.run(args, host)).result;
	const send = () => run("agent_send", { runId: "r", text: "go" });
	return { run, send, host, item, port };
}

it("groups sessions and task counts, cleaning and redacting both views", async () => {
	const { run, item, host } = setup();
	const tail = "hello\n[redacted]\n[redacted]\n❯";
	expect(await run("agents_overview")).toMatchObject([
		{ sessions: [{ runId: "r", agent: "codex", state: "idle", tail }], taskCounts: { todo: 0, doing: 1, done: 0 } },
		{ sessions: [], taskCounts: { doing: 0 } },
	]);
	expect(await run("agent_read", { runId: "r" })).toMatchObject({ text: tail });
	item.exited = true;
	host.tasks = undefined;
	const result = (await run("agents_overview")) as object[];
	expect(result[0]).toMatchObject({ sessions: [{ state: "ended" }] });
	expect(result[0]).not.toHaveProperty("taskCounts");
});

it("pages cleaned output and defaults to the tail", async () => {
	const { run, port } = setup();
	const data = Array.from({ length: 900 }, (_, i) => "line " + i).join("\n");
	port.backlog.mockResolvedValue(data.replaceAll("\n", "\r\n"));
	const read = (since?: number) => run("agent_read", { runId: "r", since });
	expect(await read(0)).toMatchObject({ text: data.slice(0, 4000), cursor: 4000, more: true });
	expect(await read(4000)).toMatchObject({ text: data.slice(4000), cursor: data.length, more: false });
	expect(await read()).toMatchObject({ text: data.slice(-4000) });
});

it("refuses missing, exited and swarm targets before approval", async () => {
	const { send, item, port } = setup();
	item.runId = "other";
	await expect(send()).rejects.toThrow(/Unknown/);
	item.runId = "r";
	item.exited = true;
	await expect(send()).rejects.toThrow(/exited/);
	item.exited = false;
	item.swarmRole = "worker";
	await expect(send()).rejects.toThrow(/swarm_message/);
	expect(port.write).not.toHaveBeenCalled();
});

it("writes and tracks only after approval", async () => {
	const { send, port } = setup();
	const result = send();
	const [{ id, request }] = pendingApprovals();
	expect(request).toMatchObject({ kind: "app", projectPath: "/a", message: 'Send to Fix in Alpha: "go"' });
	expect(port.write).not.toHaveBeenCalled();
	answerApproval(id, "approved");
	await result;
	expect(port.write).toHaveBeenCalledWith("r", "go", expect.any(Function));
	expect(trackHandoff).toHaveBeenCalledWith(expect.objectContaining({ runId: "r" }));
});

it.each(["declined", "revoked"])("blocks delivery when %s", async (reason) => {
	const { send, port } = setup();
	const result = send();
	if (reason === "revoked") clearLeaders();
	answerApproval(pendingApprovals()[0].id, reason === "declined" ? "declined" : "approved");
	await expect(result).rejects.toThrow(reason === "declined" ? /Nothing was sent/ : /live lead/);
	expect(port.write).not.toHaveBeenCalled();
	expect(trackHandoff).not.toHaveBeenCalled();
});

it("starts under the named account and pastes the prompt in an allowed project", async () => {
	const { run, port } = setup();
	setProjectAllowed("/a", true);
	expect(
		await run("agent_start", {
			project: "alpha",
			agentId: "codex",
			account: "work",
			title: "Review",
			prompt: "review",
		}),
	).toEqual({ runId: "new" });
	expect(port.start).toHaveBeenCalledWith({ projectPath: "/a", agentId: "codex", accountId: "acct", title: "Review" });
	expect(port.paste).toHaveBeenCalledWith("new", "review");
	expect(trackHandoff).toHaveBeenCalledWith(expect.objectContaining({ runId: "new", label: "Review" }));
});

it("requires a lead for every tool", async () => {
	const { host } = setup();
	host.leader = undefined;
	for (const tool of sessionTools) await expect(tool.run({}, host)).rejects.toBeInstanceOf(Refusal);
});
