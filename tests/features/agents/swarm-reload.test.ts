// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { COMPLETION_MARKER } from "@/features/agents/lib/swarm/swarm-plan";
import { forgetRuns, resumeSwarms, swarmReport, trackSwarm } from "@/features/agents/lib/swarm/swarm-runs";

vi.mock("@/shared/terminal/terminal-pool", () => ({}));

type StatusEvent = { runId: string; status: string; exitCode?: number };
const statusListeners = new Set<(event: StatusEvent) => void>();
const CODE = "aaaa1111bbbb2222";

beforeEach(() => {
	localStorage.clear();
	const none = () => () => undefined;
	vi.stubGlobal("lazify", {
		onPtyData: none,
		onSessionKilled: none,
		onAgentAttention: none,
		onScriptStatus: (listener: (event: StatusEvent) => void) => {
			statusListeners.add(listener);
			return () => statusListeners.delete(listener);
		},
	});
});

afterEach(() => {
	forgetRuns();
	statusListeners.clear();
	vi.unstubAllGlobals();
});

const persistTwoSwarms = () => {
	for (const id of ["one", "two"])
		trackSwarm({ workspaceId: id, projectPath: `/${id}`, operation: id }, [
			{ name: `W-${id}`, scope: id, runId: `run-${id}`, completionCode: CODE },
		]);
	forgetRuns();
};

it("sees a worker of a later swarm exit while an earlier swarm's history is still being replayed", async () => {
	persistTwoSwarms();
	let finishFirstBacklog: (data: string) => void = () => undefined;
	const backlog = (runId: string) =>
		runId === "run-one" ? new Promise<string>((resolve) => (finishFirstBacklog = resolve)) : Promise.resolve("");

	const resumed = resumeSwarms(() => true, backlog);
	await Promise.resolve();
	for (const listener of statusListeners) listener({ runId: "run-two", status: "done", exitCode: 0 });
	finishFirstBacklog("");
	await resumed;

	expect(swarmReport("two")?.workers.map((worker) => worker.state)).toEqual(["finished"]);
});

it("replays a completion line printed while the page was away", async () => {
	persistTwoSwarms();
	await resumeSwarms(
		() => true,
		async (runId) => (runId === "run-one" ? `${COMPLETION_MARKER} ${CODE} finished\n` : ""),
	);
	expect(swarmReport("one")?.workers.map((worker) => worker.completion)).toEqual(["reported"]);
	expect(swarmReport("two")?.workers.map((worker) => worker.completion)).toEqual(["pending"]);
});
