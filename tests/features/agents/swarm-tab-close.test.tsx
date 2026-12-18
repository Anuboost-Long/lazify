// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SwarmBridge } from "@/features/agents/components/swarm/SwarmBridge";
import { loadWallLayout, saveWallLayout } from "@/features/agents/hooks/monitor-session-registry";
import { COMPLETION_MARKER } from "@/features/agents/lib/swarm/swarm-plan";
import {
	forgetRuns,
	markReleased,
	runOf,
	swarmReport,
	trackSwarm,
	watchRuns,
} from "@/features/agents/lib/swarm/swarm-runs";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

vi.mock("@/shared/terminal", () => ({
	announceReplacement: vi.fn(),
	beginRestart: vi.fn(),
	disposeRun: vi.fn(),
	endRestart: vi.fn(),
	isRestarting: () => false,
	onRunReplaced: () => () => {},
	rebindRun: vi.fn(),
}));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));
const bridge = vi.hoisted(() => ({ host: null as SwarmHost | null }));
vi.mock("@/features/agents/lib/swarm/swarm-server", async (importOriginal) => {
	const original = await importOriginal<typeof import("@/features/agents/lib/swarm/swarm-server")>();
	return {
		...original,
		setSwarmHost: (next: SwarmHost | null) => {
			bridge.host = next;
			original.setSwarmHost(next);
		},
	};
});

const listeners = new Set<(event: { runId: string; data: string }) => void>();
const emit = (runId: string, data: string) => listeners.forEach((listener) => listener({ runId, data }));
const CODES = { a: "aaaa1111bbbb2222", b: "cccc3333dddd4444" };
const done = (code: string) => `${COMPLETION_MARKER} ${code} finished\n`;
const session = (runId: string) => ({
	runId,
	projectPath: "/demo",
	projectName: "Demo",
	scriptName: "Claude",
	isAgent: true,
});

let live = [session("run-a"), session("run-b")];
const stopsSession = async (runId: string) => {
	live = live.filter((found) => found.runId !== runId);
};
const stopScript = vi.fn(stopsSession);

beforeEach(() => {
	vi.useFakeTimers();
	localStorage.clear();
	live = [session("run-a"), session("run-b")];
	stopScript.mockReset().mockImplementation(stopsSession);
	const subscribe = () => () => {};
	vi.stubGlobal("lazify", {
		listSessions: async () => live,
		listAgents: async () => [{ id: "claude", label: "Claude", available: true }],
		stopScript,
		ptyBacklog: async () => ({ data: "", seq: 0 }),
		onPtyData: (listener: (event: { runId: string; data: string }) => void) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		onScriptStatus: subscribe,
		onSessionKilled: subscribe,
		onAgentAttention: subscribe,
	});
	saveWallLayout({
		refs: {
			"run-a": { runId: "run-a", order: 0, size: "default", workspaceId: "swarm" },
			"run-b": { runId: "run-b", order: 1, size: "default", workspaceId: "swarm" },
		},
		workspaces: {
			swarm: {
				kind: "task",
				id: "swarm",
				name: "Op",
				projectPath: "/demo",
				projectName: "Demo",
				createdAt: new Date().toISOString(),
			},
		},
		activeWorkspaceId: "swarm",
		activeRunId: null,
		monitorMode: true,
		columns: "auto",
	});
	watchRuns();
	trackSwarm({ workspaceId: "swarm", projectPath: "/demo", operation: "Op" }, [
		{ name: "A", scope: "a", runId: "run-a", completionCode: CODES.a },
		{ name: "B", scope: "b", runId: "run-b", completionCode: CODES.b },
	]);
});

afterEach(() => {
	cleanup();
	forgetRuns();
	listeners.clear();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

async function mountBridge() {
	render(
		<Provider>
			<MemoryRouter>
				<SwarmBridge projects={[]} />
			</MemoryRouter>
		</Provider>,
	);
	await act(() => vi.advanceTimersByTimeAsync(0));
}

it("removes the task tab and its panels once every worker has finished", async () => {
	await mountBridge();
	expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual(["swarm"]);

	act(() => emit("run-a", done(CODES.a)));
	await act(() => vi.advanceTimersByTimeAsync(11_000));
	expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual(["swarm"]);
	expect(stopScript).not.toHaveBeenCalled();

	act(() => emit("run-b", done(CODES.b)));
	await act(() => vi.advanceTimersByTimeAsync(11_000));
	expect(swarmReport("swarm")?.workers.map((worker) => worker.state)).toEqual(["released", "released"]);
	expect(stopScript.mock.calls.map(([runId]) => runId).sort()).toEqual(["run-a", "run-b"]);
	const layout = loadWallLayout();
	expect({
		workspaces: Object.keys(layout.workspaces ?? {}),
		refs: Object.keys(layout.refs),
		active: layout.activeWorkspaceId,
	}).toEqual({
		workspaces: [],
		refs: [],
		active: null,
	});
});

it("after a reload forgets the in-memory swarm, re-adopts it and still closes the tab when the last worker finishes", async () => {
	forgetRuns();
	(
		globalThis.lazify as unknown as { ptyBacklog: (runId: string) => Promise<{ data: string; seq: number }> }
	).ptyBacklog = async (runId) => ({ data: runId === "run-a" ? done(CODES.a) : "", seq: 0 });
	expect(swarmReport("swarm")).toBeNull();

	await mountBridge();
	expect(swarmReport("swarm")?.workers.map((worker) => worker.completion)).toEqual(["reported", "pending"]);
	await act(() => vi.advanceTimersByTimeAsync(60_000));
	expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual(["swarm"]);
	expect(stopScript).not.toHaveBeenCalled();

	act(() => emit("run-b", done(CODES.b)));
	await act(() => vi.advanceTimersByTimeAsync(11_000));
	expect(stopScript.mock.calls.map(([runId]) => runId).sort()).toEqual(["run-a", "run-b"]);
	expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual([]);
});

it("keeps the panel, the tab and the tracking when stopping a finished worker fails, and leaves the worker to be released again", async () => {
	await mountBridge();
	stopScript.mockImplementation(async (runId: string) => {
		if (runId === "run-b") throw new Error("kill timed out");
		live = live.filter((found) => found.runId !== runId);
	});
	act(() => emit("run-a", done(CODES.a)));
	act(() => emit("run-b", done(CODES.b)));
	await act(() => vi.advanceTimersByTimeAsync(11_000));

	const layout = loadWallLayout();
	expect(Object.keys(layout.refs)).toEqual(["run-b"]);
	expect(Object.keys(layout.workspaces ?? {})).toEqual(["swarm"]);
	const report = swarmReport("swarm");
	expect(report?.workers.map((worker) => [worker.name, worker.state])).toEqual([
		["A", "released"],
		["B", expect.stringMatching(/running|waiting/)],
	]);
	expect(live.map((found) => found.runId)).toEqual(["run-b"]);
});

it("removes the tab after a worker was released earlier and the last one then finishes", async () => {
	await mountBridge();
	act(() => emit("run-a", done(CODES.a)));
	const first = runOf("swarm", "run-a");
	if (!first || !bridge.host) throw new Error("worker or host missing");
	await act(async () => {
		await bridge.host?.release("run-a");
		markReleased(first);
	});
	expect(Object.keys(loadWallLayout().refs)).toEqual(["run-b"]);
	expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual(["swarm"]);

	act(() => emit("run-b", done(CODES.b)));
	await act(() => vi.advanceTimersByTimeAsync(11_000));
	expect(stopScript.mock.calls.map(([runId]) => runId)).toEqual(["run-a", "run-b"]);
	expect(Object.keys(loadWallLayout().refs)).toEqual([]);
	expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual([]);
});

it("after a reload where every worker already ended, drops the leftover task tab once it is past its grace", async () => {
	live = [];
	forgetRuns();
	saveWallLayout({
		...loadWallLayout(),
		workspaces: {
			swarm: {
				kind: "task",
				id: "swarm",
				name: "Op",
				projectPath: "/demo",
				projectName: "Demo",
				createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
			},
		},
	});
	await mountBridge();
	await act(() => vi.advanceTimersByTimeAsync(60_000));
	expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual([]);
});

it("after a reload where one unrelated session is live, drops the leftover task tab once it is past its grace", async () => {
	live = [session("unrelated")];
	forgetRuns();
	saveWallLayout({
		...loadWallLayout(),
		workspaces: {
			swarm: {
				kind: "task",
				id: "swarm",
				name: "Op",
				projectPath: "/demo",
				projectName: "Demo",
				createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
			},
		},
	});
	await mountBridge();
	await act(() => vi.advanceTimersByTimeAsync(60_000));
	expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual([]);
});
