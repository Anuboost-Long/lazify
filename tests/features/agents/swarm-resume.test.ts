// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { COMPLETION_MARKER } from "@/features/agents/lib/swarm/swarm-plan";
import {
	adoptSwarms,
	detachLeaders,
	listSwarms,
	forgetRuns,
	resumeSwarms,
	runOf,
	swarmReport,
	trackSwarm,
	watchRuns,
} from "@/features/agents/lib/swarm/swarm-runs";

const CODE_A = "aaaa1111bbbb2222";
const CODE_B = "cccc3333dddd4444";
const KEY = "lazify.swarm.tracked";
const SPACE = { workspaceId: "swarm-1", projectPath: "/w/demo", operation: "Op" };
const listeners = new Set<(event: { runId: string; data: string }) => void>();

beforeEach(() => {
	localStorage.clear();
	vi.stubGlobal("lazify", {
		onPtyData: (listener: (event: { runId: string; data: string }) => void) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		onScriptStatus: () => () => undefined,
		onSessionKilled: () => () => undefined,
		onAgentAttention: () => () => undefined,
	});
	watchRuns();
	trackSwarm(SPACE, [
		{ name: "A", scope: "a", runId: "run-a", completionCode: CODE_A },
		{ name: "B", scope: "b", runId: "run-b", completionCode: CODE_B },
	]);
});

afterEach(() => {
	forgetRuns();
	listeners.clear();
	vi.unstubAllGlobals();
});

it("keeps the workers when access ends, and only the leader goes", () => {
	detachLeaders();
	expect(swarmReport("swarm-1")?.workers).toHaveLength(2);
	expect(runOf("swarm-1", "run-a")?.state).toBe("running");
});

it("stores no leader, token or output, only what a reload needs to find the workers", () => {
	const stored = localStorage.getItem(KEY) ?? "";
	expect(JSON.parse(stored)).toEqual([
		{
			...SPACE,
			workers: [
				{ runId: "run-a", name: "A", scope: "a", completionCode: CODE_A },
				{ runId: "run-b", name: "B", scope: "b", completionCode: CODE_B },
			],
		},
	]);
	expect(stored).not.toMatch(/token|leader|output/i);
});

it("re-adopts live workers after a reload and sees a completion printed meanwhile", async () => {
	forgetRuns();
	expect(swarmReport("swarm-1")).toBeNull();
	const history = (runId: string) =>
		Promise.resolve(runId === "run-a" ? `${COMPLETION_MARKER} ${CODE_A} wrote the files\n` : "still working\n");
	await resumeSwarms((runId) => runId !== "gone", history);
	const report = swarmReport("swarm-1");
	expect(report?.workers.map((worker) => [worker.name, worker.completion])).toEqual([
		["A", "reported"],
		["B", "pending"],
	]);
	expect(report?.settled).toBe(false);
});

it("drops a worker whose session is gone, and the whole swarm when none is left", async () => {
	forgetRuns();
	await resumeSwarms(
		(runId) => runId === "run-b",
		async () => "",
	);
	expect(swarmReport("swarm-1")?.workers.map((worker) => worker.name)).toEqual(["B"]);
	forgetRuns();
	await resumeSwarms(
		() => false,
		async () => "",
	);
	expect(swarmReport("swarm-1")).toBeNull();
	expect(localStorage.getItem(KEY)).toBeNull();
});

it("does not replace a swarm that is already tracked", async () => {
	const before = runOf("swarm-1", "run-a");
	await resumeSwarms(
		() => true,
		async () => "",
	);
	expect(runOf("swarm-1", "run-a")).toBe(before);
});

const lead = { runId: "lead-1", agentId: "claude", projectPath: "/w/demo" };
const successor = { ...lead, runId: "lead-2" };
const ownedBy = (leader: typeof lead) => listSwarms(leader).map((report) => report?.workspaceId);

async function reloadedWithFormerLeader() {
	forgetRuns();
	trackSwarm({ ...SPACE, leader: lead }, [{ name: "A", scope: "a", runId: "run-a", completionCode: CODE_A }]);
	forgetRuns();
	await resumeSwarms(
		() => true,
		async () => "",
	);
}

it("remembers only the run id of the leader a swarm had, never a credential", () => {
	forgetRuns();
	trackSwarm({ ...SPACE, leader: lead }, [{ name: "A", scope: "a", runId: "run-a", completionCode: CODE_A }]);
	const stored = localStorage.getItem(KEY) ?? "";
	expect(JSON.parse(stored)[0].leaderRunId).toBe("lead-1");
	expect(stored).not.toMatch(/token|bearer|agentId/i);
});

it("leaves a resumed swarm without a leader until a session leads in the old leader's place", async () => {
	await reloadedWithFormerLeader();
	expect(ownedBy(lead)).toEqual([]);
	expect(ownedBy(successor)).toEqual([]);
	expect(adoptSwarms(successor, "lead-1")).toBe(1);
	expect(ownedBy(successor)).toEqual(["swarm-1"]);
	expect(JSON.parse(localStorage.getItem(KEY) ?? "[]")[0].leaderRunId).toBe("lead-2");
});

it("never hands a swarm to another run, another project, or twice", async () => {
	await reloadedWithFormerLeader();
	expect(adoptSwarms(successor, "someone-else")).toBe(0);
	expect(adoptSwarms({ ...successor, projectPath: "/other" }, "lead-1")).toBe(0);
	expect(adoptSwarms(successor, "lead-1")).toBe(1);
	expect(adoptSwarms({ ...lead, runId: "lead-3" }, "lead-1")).toBe(0);
	expect(ownedBy(successor)).toEqual(["swarm-1"]);
});
