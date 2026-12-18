// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { swarmMcpHandler } from "@/features/agents/lib/swarm/swarm-mcp";
import { COMPLETION_MARKER } from "@/features/agents/lib/swarm/swarm-plan";
import {
	forgetRuns,
	IDLE_NOTICE_MS,
	onWorkerNotice,
	swarmReport,
	trackSwarm,
	watchRuns,
	type WorkerNotice,
} from "@/features/agents/lib/swarm/swarm-runs";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

const CODE_A = "aaaa1111bbbb2222";
const CODE_B = "cccc3333dddd4444";
const SPACE = { workspaceId: "swarm-1", projectPath: "/w/demo", operation: "Op" };

type Listener = (event: never) => void;
const listeners: Record<string, Set<Listener>> = {};
const on = (name: string) => (callback: Listener) => {
	(listeners[name] ??= new Set()).add(callback);
	return () => listeners[name].delete(callback);
};
const emit = (name: string, event: object) => {
	for (const callback of listeners[name] ?? []) callback(event as never);
};
const output = (runId: string, data: string) => emit("onPtyData", { runId, data });
const done = (code: string, summary = "wrote the files") => `${COMPLETION_MARKER} ${code} ${summary}\n`;
const worker = (name: string, runId: string, completionCode?: string) => ({ name, scope: name, runId, completionCode });
const reportOf = (runId: string) => swarmReport("swarm-1")?.workers.find((entry) => entry.runId === runId);

const lead = (host: Partial<SwarmHost>, bearer = "t") => {
	const call = swarmMcpHandler("t", host as SwarmHost, () => undefined);
	return async (name: string, args: object = {}) => {
		const response = await call({
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: `Bearer ${bearer}` },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
		});
		const result = JSON.parse(response.body).result;
		return { isError: result.isError as boolean, text: result.content[0].text as string };
	};
};

let notices: WorkerNotice[];
let stopNotices: () => void;

beforeEach(() => {
	vi.useFakeTimers();
	for (const name of ["onPtyData", "onScriptStatus", "onSessionKilled", "onAgentAttention"]) listeners[name]?.clear();
	globalThis.lazify = {
		onPtyData: on("onPtyData"),
		onScriptStatus: on("onScriptStatus"),
		onSessionKilled: on("onSessionKilled"),
		onAgentAttention: on("onAgentAttention"),
	} as never;
	watchRuns();
	trackSwarm(SPACE, [worker("A", "run-a", CODE_A), worker("B", "run-b", CODE_B)]);
	notices = [];
	stopNotices = onWorkerNotice((notice) => notices.push(notice));
});

afterEach(() => {
	stopNotices();
	forgetRuns();
	vi.useRealTimers();
});

describe("done notices", () => {
	it("tells the lead about each worker on its own, once, without the private code", async () => {
		output("run-a", done(CODE_A, "added the route"));
		await vi.advanceTimersByTimeAsync(1_000);
		expect(notices).toMatchObject([{ runId: "run-a", name: "A", state: "reported", quote: "added the route" }]);
		expect(JSON.stringify(notices[0].quote)).not.toContain(CODE_A);

		output("run-a", "more output\n");
		await vi.advanceTimersByTimeAsync(2_000);
		expect(notices).toHaveLength(1);

		output("run-b", done(CODE_B));
		await vi.advanceTimersByTimeAsync(1_000);
		expect(notices.map((notice) => notice.runId)).toEqual(["run-a", "run-b"]);
	});

	it("does not notify twice when a reported worker later exits", async () => {
		output("run-a", done(CODE_A));
		await vi.advanceTimersByTimeAsync(1_000);
		emit("onScriptStatus", { runId: "run-a", status: "done", exitCode: 0 });
		expect(notices).toHaveLength(1);
	});

	it("notifies for a clean exit, a failure and a stop by the user", () => {
		emit("onScriptStatus", { runId: "run-a", status: "done", exitCode: 0 });
		emit("onScriptStatus", { runId: "run-b", status: "done", exitCode: 2 });
		expect(notices.map((notice) => notice.state)).toEqual(["finished", "failed"]);
		trackSwarm({ ...SPACE, workspaceId: "swarm-2" }, [worker("C", "run-c")]);
		emit("onSessionKilled", { runId: "run-c" });
		expect(notices.at(-1)).toMatchObject({ runId: "run-c", state: "stopped" });
	});

	it("stays silent for a stop the lead asked for", async () => {
		const call = lead({ stop: async () => undefined });
		await call("swarm_stop", { workspaceId: "swarm-1", runId: "run-b" });
		emit("onSessionKilled", { runId: "run-b" });
		expect(notices).toEqual([]);
	});

	it("notifies again after a follow-up assignment", async () => {
		const { pendingApprovals, answerApproval, subscribeApprovals } =
			await import("@/features/agents/lib/swarm/swarm-approval");
		const call = lead({ write: async () => true });
		output("run-a", done(CODE_A));
		await vi.advanceTimersByTimeAsync(1_000);
		const stop = subscribeApprovals(() => {
			const next = pendingApprovals()[0];
			if (!next) return;
			stop();
			answerApproval(next.id, "approved");
		});
		const sent = await call("swarm_message", { workspaceId: "swarm-1", runId: "run-a", message: "also add tests" });
		expect(sent.isError).toBeFalsy();
		emit("onScriptStatus", { runId: "run-a", status: "done", exitCode: 0 });
		expect(notices.map((notice) => notice.state)).toEqual(["reported", "finished"]);
	});

	it("wakes swarm_wait with worker_done only when asked", async () => {
		const call = lead({});
		const waiting = call("swarm_wait", { workspaceId: "swarm-1", timeoutSeconds: 30, untilWorkerDone: true });
		output("run-a", done(CODE_A));
		await vi.advanceTimersByTimeAsync(1_000);
		expect(JSON.parse((await waiting).text).reason).toBe("worker_done");
	});
});

describe("closing finished workers", () => {
	it("releases a failed worker's panel and refuses a running one", async () => {
		const release = vi.fn(async () => undefined);
		const call = lead({ release });
		emit("onScriptStatus", { runId: "run-a", status: "done", exitCode: 1 });
		expect((await call("swarm_release", { workspaceId: "swarm-1", runId: "run-b" })).isError).toBe(true);
		expect((await call("swarm_release", { workspaceId: "swarm-1", runId: "run-a" })).isError).toBeFalsy();
		expect(release.mock.calls).toEqual([["run-a"]]);
		expect(reportOf("run-a")?.state).toBe("released");
		expect(reportOf("run-b")?.state).toBe("running");
	});
});

describe("swarm_list", () => {
	it("lists only the swarms of the calling lead", async () => {
		const { reserveLeader } = await import("@/features/agents/lib/swarm/swarm-leaders");
		const leader = reserveLeader("key", "claude").bind("lead-1", "/w/demo");
		trackSwarm({ ...SPACE, workspaceId: "swarm-mine", leader }, [worker("M", "run-m")]);
		const names = async (bearer?: string) =>
			JSON.parse((await lead({}, bearer)("swarm_list")).text).swarms.map(
				(swarm: { workspaceId: string }) => swarm.workspaceId,
			);
		expect(await names("key")).toEqual(["swarm-mine"]);
		expect(await names()).toEqual(["swarm-1"]);
	});
});

describe("quiet notices", () => {
	it("tells the lead once when a worker that should report goes quiet without reporting", async () => {
		output("run-a", "working on it\n");
		await vi.advanceTimersByTimeAsync(IDLE_NOTICE_MS - 1);
		expect(notices).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(1);
		expect(notices).toMatchObject([{ runId: "run-a", state: "idle", quote: expect.stringContaining("working on it") }]);
		await vi.advanceTimersByTimeAsync(IDLE_NOTICE_MS * 2);
		expect(notices).toHaveLength(1);
	});

	it("stays quiet for a worker that reported, and restarts the wait on new output", async () => {
		output("run-a", done(CODE_A));
		output("run-b", "still going\n");
		await vi.advanceTimersByTimeAsync(IDLE_NOTICE_MS - 1_000);
		output("run-b", "more\n");
		await vi.advanceTimersByTimeAsync(IDLE_NOTICE_MS - 1_000);
		expect(notices.map((notice) => notice.state)).toEqual(["reported"]);
	});
});
