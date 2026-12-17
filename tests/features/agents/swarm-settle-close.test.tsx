// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SwarmBridge } from "@/features/agents/components/swarm/SwarmBridge";
import { COMPLETION_MARKER } from "@/features/agents/lib/swarm/swarm-plan";
import {
	forgetRuns,
	rearmNotice,
	runOf,
	swarmReport,
	trackSwarm,
	watchRuns,
} from "@/features/agents/lib/swarm/swarm-runs";

let panels: { runId: string; exited: boolean }[] = [];
const clear = vi.fn(async (_runId: string) => undefined);
vi.mock("@/features/agents/hooks/use-monitor-panels", () => ({ useMonitorPanels: () => ({ clear, panels }) }));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));

const listeners = new Set<(event: { runId: string; data: string }) => void>();
const emit = (runId: string, data: string) => listeners.forEach((listener) => listener({ runId, data }));
const CODES = { a: "aaaa1111bbbb2222", b: "cccc3333dddd4444" };
const done = (code: string) => `${COMPLETION_MARKER} ${code} finished\n`;

beforeEach(() => {
	vi.useFakeTimers();
	clear.mockClear();
	panels = [];
	localStorage.clear();
	vi.stubGlobal("lazify", {
		onPtyData: (listener: (event: { runId: string; data: string }) => void) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		onScriptStatus: () => () => undefined,
		onSessionKilled: () => () => undefined,
		onAgentAttention: () => () => undefined,
		listAgents: async () => [],
		ptyBacklog: async (runId: string) => ({ data: runId === "run-a" ? done(CODES.a) : "", seq: 0 }),
	});
	watchRuns();
	trackSwarm({ workspaceId: "swarm", projectPath: "/demo", operation: "Op" }, [
		{ name: "A", scope: "a", runId: "run-a", completionCode: CODES.a },
		{ name: "B", scope: "b", runId: "run-b", completionCode: CODES.b },
	]);
	render(
		<MemoryRouter>
			<SwarmBridge projects={[]} />
		</MemoryRouter>,
	);
});

afterEach(() => {
	cleanup();
	forgetRuns();
	listeners.clear();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it("keeps every panel while one worker is still running", async () => {
	act(() => emit("run-a", done(CODES.a)));
	await act(() => vi.advanceTimersByTimeAsync(60_000));
	expect(clear).not.toHaveBeenCalled();
});

it("closes the panels a few seconds after the last worker reports, not before", async () => {
	act(() => emit("run-a", done(CODES.a)));
	act(() => emit("run-b", done(CODES.b)));
	await act(() => vi.advanceTimersByTimeAsync(5_000));
	expect(clear).not.toHaveBeenCalled();
	await act(() => vi.advanceTimersByTimeAsync(6_000));
	expect(clear.mock.calls.map(([runId]) => runId).sort()).toEqual(["run-a", "run-b"]);
	expect(swarmReport("swarm")?.workers.map((worker) => worker.state)).toEqual(["released", "released"]);
});

it("leaves a worker alone that was given more work during the wait", async () => {
	act(() => emit("run-a", done(CODES.a)));
	act(() => emit("run-b", done(CODES.b)));
	const run = runOf("swarm", "run-a");
	if (!run) throw new Error("run-a isn't tracked");
	run.completion = null;
	run.completionCode = "eeee5555ffff6666";
	rearmNotice(run);
	await act(() => vi.advanceTimersByTimeAsync(11_000));
	expect(clear).not.toHaveBeenCalled();
});

it("re-adopts the workers still on screen after a reload and closes them once they have all reported", async () => {
	forgetRuns();
	cleanup();
	trackSwarm({ workspaceId: "swarm", projectPath: "/demo", operation: "Op" }, [
		{ name: "A", scope: "a", runId: "run-a", completionCode: CODES.a },
		{ name: "B", scope: "b", runId: "run-b", completionCode: CODES.b },
	]);
	forgetRuns();
	panels = [
		{ runId: "run-a", exited: false },
		{ runId: "run-b", exited: false },
	];
	render(
		<MemoryRouter>
			<SwarmBridge projects={[]} />
		</MemoryRouter>,
	);
	await act(() => vi.advanceTimersByTimeAsync(0));
	expect(swarmReport("swarm")?.workers.map((worker) => worker.completion)).toEqual(["reported", "pending"]);
	await act(() => vi.advanceTimersByTimeAsync(60_000));
	expect(clear).not.toHaveBeenCalled();
	act(() => emit("run-b", done(CODES.b)));
	await act(() => vi.advanceTimersByTimeAsync(11_000));
	expect(clear.mock.calls.map(([runId]) => runId).sort()).toEqual(["run-a", "run-b"]);
});

it("closes a swarm that finished entirely while the page was reloading", async () => {
	forgetRuns();
	cleanup();
	trackSwarm({ workspaceId: "swarm", projectPath: "/demo", operation: "Op" }, [
		{ name: "A", scope: "a", runId: "run-a", completionCode: CODES.a },
		{ name: "B", scope: "b", runId: "run-b", completionCode: CODES.b },
	]);
	forgetRuns();
	(
		globalThis.lazify as unknown as { ptyBacklog: (runId: string) => Promise<{ data: string; seq: number }> }
	).ptyBacklog = async (runId) => ({ data: done(runId === "run-a" ? CODES.a : CODES.b), seq: 0 });
	panels = [
		{ runId: "run-a", exited: false },
		{ runId: "run-b", exited: false },
	];
	render(
		<MemoryRouter>
			<SwarmBridge projects={[]} />
		</MemoryRouter>,
	);
	await act(() => vi.advanceTimersByTimeAsync(0));
	expect(swarmReport("swarm")?.settled).toBe(true);
	await act(() => vi.advanceTimersByTimeAsync(11_000));
	expect(clear.mock.calls.map(([runId]) => runId).sort()).toEqual(["run-a", "run-b"]);
});
