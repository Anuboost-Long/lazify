// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setProjectAllowed } from "@/features/agents/lib/swarm/swarm-approval";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import { swarmMcpHandler } from "@/features/agents/lib/swarm/swarm-mcp";
import { COMPLETION_MARKER, planProblem } from "@/features/agents/lib/swarm/swarm-plan";
import {
	adoptSwarms,
	detachLeaders,
	forgetRuns,
	onWorkerNotice,
	readRun,
	resumeSwarms,
	runOf,
	swarmReport,
	trackSwarm,
	watchRuns,
} from "@/features/agents/lib/swarm/swarm-runs";
import { swarmTools, type SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

const replacedListeners = vi.hoisted(() => new Set<(event: { fromRunId: string; toRunId: string | null }) => void>());
vi.mock("@/shared/terminal", () => ({
	onRunReplaced: (listener: (event: { fromRunId: string; toRunId: string | null }) => void) => {
		replacedListeners.add(listener);
		return () => replacedListeners.delete(listener);
	},
}));

const outputs = new Set<(event: { runId: string; data: string }) => void>();
const print = (runId: string, data: string) => {
	for (const listener of [...outputs]) listener({ runId, data });
};
const CODE = "aaaa1111bbbb2222";
const stored = () => JSON.parse(localStorage.getItem("lazify.swarm.tracked") ?? "[]");
const DEMO = "/w/demo";

let host: SwarmHost;
const call = (name: string, args: Record<string, unknown>) =>
	swarmTools.find((tool) => tool.name === name)!.run(args, host);

beforeEach(() => {
	localStorage.clear();
	setProjectAllowed(DEMO, true);
	const none = () => () => undefined;
	vi.stubGlobal("lazify", {
		onPtyData: (listener: (event: { runId: string; data: string }) => void) => {
			outputs.add(listener);
			return () => outputs.delete(listener);
		},
		onScriptStatus: none,
		onSessionKilled: none,
		onAgentAttention: none,
	});
	watchRuns();
	host = {
		projects: () => [{ projectName: "Demo", projectPath: DEMO } as never],
		agents: async () => [{ id: "codex", label: "Codex", available: true }],
		launcher: {
			createWorkspace: (input) => ({ ...input, id: "s", createdAt: "now" }),
			start: async ({ title }) => `run-${title}`,
		},
		write: vi.fn(async () => true),
		stop: vi.fn(async () => undefined),
		release: vi.fn(async () => undefined),
	};
});

afterEach(() => {
	forgetRuns();
	outputs.clear();
	setProjectAllowed(DEMO, false);
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const track = (...names: string[]) =>
	trackSwarm(
		{ workspaceId: "s", projectPath: DEMO, operation: "Op" },
		names.map((name) => ({ name, scope: name, runId: `run-${name}`, completionCode: CODE })),
	);

it("remembers a swarm started by swarm_start, so a reload picks its workers up again", async () => {
	await call("swarm_start", {
		project: "Demo",
		operation: "Op",
		objective: "Goal",
		agentId: "codex",
		reportCompletion: true,
		workers: [{ name: "A", scope: "a", kind: "ui" }],
	});
	expect(stored()).toMatchObject([{ workspaceId: "s", workers: [{ runId: "run-A", name: "A" }] }]);

	forgetRuns();
	await resumeSwarms(
		() => true,
		async () => "",
	);
	expect(swarmReport("s")?.workers).toMatchObject([{ runId: "run-A", completion: "pending" }]);
});

it("doesn't read an earlier completion as the answer to a follow-up after a reload", async () => {
	track("A");
	const history = `${COMPLETION_MARKER} ${CODE} first job done\n`;
	print("run-A", history);
	await call("swarm_message", { workspaceId: "s", runId: "run-A", message: "second job" });

	forgetRuns();
	await resumeSwarms(
		() => true,
		async () => history,
	);
	expect(swarmReport("s")?.workers).toMatchObject([{ completion: "pending" }]);
});

it("remembers the new session when a worker is restarted", () => {
	track("A");
	for (const listener of replacedListeners) listener({ fromRunId: "run-A", toRunId: "run-A2" });
	expect(stored()).toMatchObject([{ workers: [{ runId: "run-A2" }] }]);
});

it.each([
	["isn't delivered", async () => false],
	["fails", async () => Promise.reject(new Error("terminal gone"))],
])("keeps a worker's reported completion when a follow-up %s", async (_case, write) => {
	track("A");
	print("run-A", `${COMPLETION_MARKER} ${CODE} job done\n› \n`);
	const before = swarmReport("s");
	expect(before).toMatchObject({ settled: true, workers: [{ completion: "reported", reusable: true }] });

	host.write = write;
	await expect(call("swarm_message", { workspaceId: "s", runId: "run-A", message: "more" })).rejects.toThrow();
	expect(swarmReport("s")).toEqual(before);
	expect(stored()[0].workers[0].completionCode).toBe(CODE);
});

it("still tells the lead about a completion whose notice was pending when a follow-up failed", async () => {
	vi.useFakeTimers();
	const notices: string[] = [];
	const stop = onWorkerNotice((notice) => notices.push(notice.state));
	track("A");
	print("run-A", `${COMPLETION_MARKER} ${CODE} job done\n`);
	host.write = async () => false;
	await expect(call("swarm_message", { workspaceId: "s", runId: "run-A", message: "more" })).rejects.toThrow();
	await vi.advanceTimersByTimeAsync(2_000);
	expect(notices).toEqual(["reported"]);
	stop();
});

it("stops the other workers when one won't stop, and says which", async () => {
	track("A", "B", "C");
	host.stop = vi.fn(async (runId) => {
		if (runId === "run-A") throw new Error("busy");
	});
	await expect(call("swarm_stop", { workspaceId: "s" })).rejects.toThrow(/stop run-A,.*Stopped: run-B, run-C/);
	expect(swarmReport("s")?.workers.map((worker) => worker.state)).toEqual(["running", "stopped", "stopped"]);
});

it("releases the other workers when one won't close, and says which", async () => {
	track("A", "B");
	for (const name of ["A", "B"]) print(`run-${name}`, `${COMPLETION_MARKER} ${CODE} done\n`);
	host.release = vi.fn(async (runId) => {
		if (runId === "run-A") throw new Error("busy");
	});
	await expect(call("swarm_release", { workspaceId: "s" })).rejects.toThrow(/close run-A\. Closed: run-B/);
	expect(swarmReport("s")?.workers.map((worker) => worker.state)).toEqual(["running", "released"]);
});

it("hands the swarms back to their lead after access was stopped and started again", () => {
	const leader = reserveLeader("key", "claude").bind("lead-1", DEMO)!;
	trackSwarm({ workspaceId: "s", projectPath: DEMO, operation: "Op", leader }, [
		{ name: "A", scope: "a", runId: "run-A" },
	]);
	detachLeaders();
	expect(adoptSwarms({ runId: "lead-2", agentId: "claude", projectPath: DEMO }, "lead-1")).toBe(1);
	clearLeaders();
});

it("reads new output again after a cursor that points past the end", () => {
	track("A");
	print("run-A", "one\r\n");
	const run = runOf("s", "run-A")!;
	const { cursor } = readRun(run, 10_000);
	print("run-A", "two\r\n");
	expect(readRun(run, cursor).text).toBe("two\n");
});

const problem = (...scopes: string[]) =>
	planProblem(
		{
			operation: "Op",
			objective: "Goal",
			agentId: "codex",
			workers: scopes.map((scope, index) => ({ name: `W${index}`, scope })),
		},
		[{ id: "codex", label: "Codex", available: true }],
	);

it.each([
	["the whole project and a folder in it", ".", "src"],
	["a doubled slash", "src//api", "src/api"],
	["a dot inside the path", "src/./api", "src/api/users"],
	["letter case, which macOS ignores", "src/API", "src/api"],
	["two spellings of an accent", "src/caf\u00e9", "src/cafe\u0301"],
])("sees the overlap behind %s", (_case, first, second) => {
	expect(problem(first, second)).toMatch(/overlap/);
});

it("takes the whole project for one worker, and paths with spaces, quotes and unicode", () => {
	expect(problem(".")).toBeNull();
	expect(problem("src/a b", "src/it's $HOME", "src/ខ្មែរ")).toBeNull();
	expect(problem("~/Documents")).toMatch(/inside the project/);
});

it.each(["null", "3", '"text"', "[]"])("answers a body of %s with an error instead of throwing", async (body) => {
	const handle = swarmMcpHandler("t", host, () => undefined);
	const response = await handle({
		method: "POST",
		path: "/swarm-mcp",
		headers: { authorization: "Bearer t" },
		body,
	});
	expect(JSON.parse(response.body)).toMatchObject({ error: { code: -32600 } });
});
