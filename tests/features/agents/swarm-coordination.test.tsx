// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LeaderContact } from "@/features/agents/components/swarm/LeaderContact";
import { useMonitorPanels } from "@/features/agents/hooks/use-monitor-panels";
import { sendWorkerInput } from "@/features/agents/lib/swarm/swarm-input";
import { callerFor, reserveLeader, revokeLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import { forgetRuns, swarmReport, trackedSwarm, trackSwarm, watchRuns } from "@/features/agents/lib/swarm/swarm-runs";
import { swarmTools, type SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

vi.mock("@/shared/terminal/terminal-pool", () => ({}));
vi.mock("@/shared/terminal", () => ({
	isRestarting: () => false,
	onRunReplaced: (fn: Parameters<typeof replaced.on>[0]) => replaced.on(fn),
}));
vi.mock("@/features/agents/lib/swarm/swarm-approval", () => ({ requestApproval: async () => "approved" }));

function events<T>() {
	const callbacks = new Set<(event: T) => void>();
	return {
		on(fn: (event: T) => void) {
			callbacks.add(fn);
			return () => callbacks.delete(fn);
		},
		emit(event: T) {
			callbacks.forEach((fn) => fn(event));
		},
		clear() {
			callbacks.clear();
		},
	};
}
const replaced = events<{ fromRunId: string; toRunId: string | null }>();
const output = events<{ runId: string; data: string }>();
const status = events<{ runId: string; status: string }>();
const writes = vi.fn();
const backlog = vi.fn(async () => ({ data: "" }));
const workspace = (id: string) => ({ id, projectName: "Demo", projectPath: "/demo", name: id, createdAt: "now" });
const workers = [
	{ name: "A", scope: "src", kind: "other" as const },
	{ name: "B", scope: "tests", kind: "other" as const },
];
const plan = { project: "Demo", agentId: "codex", workers, operation: "Op", objective: "noop", reportCompletion: true };
const code = "aaaaaaaaaaaaaaaa";
const done = (runId: string, key: string) => output.emit({ runId, data: `LAZIFY-SWARM-DONE ${key} OK\n` });
let host: SwarmHost;
const call = (name: string, args: Record<string, unknown>) => swarmTools.find((t) => t.name === name)!.run(args, host);
function track(id = "one", runId = "A") {
	trackSwarm({ workspaceId: id, projectPath: "/demo", operation: id, leader: host.leader }, [
		{ ...workers[0], runId, completionCode: code },
	]);
}
const message = { workspaceId: "one", runId: "A", message: "check again" };
beforeEach(() => {
	vi.useFakeTimers();
	let sequence = 0;
	vi.stubGlobal("crypto", { randomUUID: () => String(++sequence).padStart(16, "0") + "0000000000000000" });
	vi.stubGlobal("lazify", {
		onPtyData: output.on,
		onScriptStatus: status.on,
		onSessionKilled: () => () => {},
		onAgentAttention: () => () => {},
		ptyWrite: writes,
		ptyBacklog: backlog,
	});
	watchRuns();
	host = {
		leader: reserveLeader("fixture", "codex").bind("lead", "/demo"),
		active: () => true,
		projects: () => [workspace("one") as never],
		agents: async () => [{ id: "codex", label: "Codex", available: true }],
		launcher: { createWorkspace: () => workspace("one"), start: async (input) => input.title },
		write: (id, text, valid?: () => boolean) => sendWorkerInput(id, text.trim(), false, valid),
		stop: async () => {},
		release: async () => {},
	};
});
afterEach(() => {
	cleanup();
	localStorage.clear();
	forgetRuns();
	status.clear();
	replaced.clear();
	output.clear();
	vi.clearAllMocks();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it("rejects a binding after exit during reservation", () => {
	const slot = reserveLeader("pending", "codex");
	status.emit({ runId: "gone", status: "done" });
	expect(slot.bind("gone", "/demo")).toBeUndefined();
	expect(callerFor("pending")).toBeUndefined();
});

it("serializes two paste/Return pairs on one run without blocking another", async () => {
	sendWorkerInput("A", "first", false);
	sendWorkerInput("A", "second", false);
	sendWorkerInput("B", "parallel", false);
	await vi.runAllTimersAsync();
	expect(writes.mock.calls).toEqual([
		["A", "first"],
		["B", "parallel"],
		["A", "\r"],
		["B", "\r"],
		["A", "second"],
		["A", "\r"],
	]);
});

it.each(["queued", "pasted"])("revokes %s worker delivery before the next write", async (phase) => {
	track();
	if (phase === "queued") backlog.mockImplementationOnce(() => new Promise(() => {}));
	const pending = call("swarm_message", message);
	const result = pending.then(
		() => "delivered",
		() => "cancelled",
	);
	await vi.advanceTimersByTimeAsync(1);
	if (phase === "queued") forgetRuns();
	else revokeLeader("lead");
	await vi.runAllTimersAsync();
	expect(writes.mock.calls).toHaveLength(phase === "queued" ? 0 : 1);
	expect(await result).toBe("cancelled");
});

it("captures completion and exit before the slower worker has returned", async () => {
	let release!: () => void;
	let firstCode = "";
	host.launcher.start = async (input) => {
		if (input.title === "B")
			await new Promise<void>((resolve) => {
				release = resolve;
			});
		else firstCode = /the code (\w+)/.exec(input.instruction)![1];
		return input.title;
	};
	const pending = call("swarm_start", plan);
	await vi.advanceTimersByTimeAsync(0);
	done("A", firstCode);
	status.emit({ runId: "A", status: "done" });
	release();
	await pending;
	expect(swarmReport("one")?.workers[0]).toMatchObject({ runId: "A", completion: "reported", state: "finished" });
});

it("does not approve an in-flight launch when its caller is revoked", async () => {
	host.launcher.start = async (input) => {
		await Promise.resolve();
		revokeLeader("lead");
		return input.title;
	};
	await expect(call("swarm_start", plan)).rejects.toThrow(/expired/i);
	expect(trackedSwarm("one")?.starting).not.toBe(true);
	expect(writes).not.toHaveBeenCalled();
});

it("rejects another workspace claiming the same worker without exposing output", async () => {
	track();
	host.launcher.createWorkspace = () => workspace("two");
	await expect(call("swarm_start", { ...plan, workers: [workers[0]] })).rejects.toThrow();
	output.emit({ runId: "A", data: "private first result\n" });
	expect(swarmReport("two")?.workers).toEqual([]);
	expect(swarmReport("one")?.workers[0].currentStep).toBe("private first result");
});

it("requires fresh completion after a follow-up and clears the previous publication", async () => {
	track();
	done("A", code);
	const summary = { workspaceId: "one", summary: "first" };
	await call("swarm_summary", summary);
	const pending = call("swarm_message", message);
	await vi.runAllTimersAsync();
	await pending;
	done("A", code);
	expect(swarmReport("one")?.settled).toBe(false);
	expect(trackedSwarm("one")?.summary).toBeUndefined();
	await expect(call("swarm_summary", summary)).rejects.toThrow();
	const fresh = /the code (\w+)/.exec(writes.mock.calls[0][1])![1];
	done("A", fresh);
	expect(swarmReport("one")?.settled).toBe(true);
	await call("swarm_summary", { ...summary, summary: "second" });
	expect(trackedSwarm("one")?.summary).toBe("second");
});

it("identifies the intended workspace in both follow-ups to one verified lead", async () => {
	track();
	track("two", "B");
	const panel = {
		runId: "lead",
		projectPath: "/demo",
		kind: "agent",
		sourceId: "codex",
		exited: false,
		swarmRole: "leader",
	} as const;
	for (const id of ["one", "two"]) {
		const view = render(<LeaderContact workspace={workspace(id)} panel={panel as never} />);
		fireEvent.change(screen.getByLabelText("Message leader"), { target: { value: "review" } });
		fireEvent.click(screen.getByText("Send to leader"));
		await act(async () => vi.runAllTimersAsync().then(() => {}));
		view.unmount();
	}
	expect(writes.mock.calls).toEqual([
		["lead", expect.stringContaining("one")],
		["lead", "\r"],
		["lead", expect.stringContaining("two")],
		["lead", "\r"],
	]);
});

it.each(["revoked", "duplicate"])("guards monitor input during refresh for a %s launch", async (scenario) => {
	if (scenario === "duplicate") track("other");
	const open = vi.fn(async () => ({ runId: "A" }));
	vi.stubGlobal("lazify", {
		...globalThis.lazify,
		listAgents: host.agents,
		openAgentTerminal: open,
		listSessions: async () => {
			if (open.mock.calls.length && scenario === "revoked") revokeLeader("lead");
			return [];
		},
	});
	const monitor = renderHook(useMonitorPanels);
	await act(async () => {});
	host.launcher.start = monitor.result.current.start;
	await act(async () => {
		await expect(call("swarm_start", { ...plan, workers: [workers[0]] })).rejects.toThrow(
			scenario === "revoked" ? /expired/i : /no worker/i,
		);
		await vi.runAllTimersAsync();
	});
	expect(open).toHaveBeenCalledTimes(1);
	expect(swarmReport("one")?.workers.map((worker) => worker.runId)).toEqual(scenario === "revoked" ? ["A"] : []);
	expect(writes).not.toHaveBeenCalled();
});

it("keeps the other publication intact when one leader reopens a single workspace", async () => {
	track();
	track("two", "B");
	done("A", code);
	done("B", code);
	for (const workspaceId of ["one", "two"]) {
		await call("swarm_summary", { workspaceId, summary: workspaceId });
	}
	const pending = call("swarm_message", message);
	await vi.runAllTimersAsync();
	await pending;
	expect(swarmReport("one")?.settled).toBe(false);
	expect(trackedSwarm("one")?.summary).toBeUndefined();
	expect(swarmReport("two")?.settled).toBe(true);
	expect(trackedSwarm("two")?.summary).toBe("two");
});

const workspaceArgs = { workspaceId: "one" };
const publication = { ...workspaceArgs, summary: "first" };

it.each([
	["done", "finished"],
	["error", "failed"],
])("remembers %s before the worker's own ID returns", async (exit, expected) => {
	let valid: boolean | undefined;
	status.emit({ runId: "B", status: "error" });
	host.launcher.start = async (input) => {
		if (input.title === "A") {
			status.emit({ runId: "unrelated", status: "error" });
			status.emit({ runId: "A", status: exit });
			await Promise.resolve();
			status.emit({ runId: "A", status: "running" });
			valid = input.onWorkerReady?.("A")?.();
		}
		return input.title;
	};
	await call("swarm_start", plan);
	expect(valid).toBe(false);
	expect(swarmReport("one")?.workers).toMatchObject([
		{ runId: "A", state: expected },
		{ runId: "B", state: "running" },
	]);
	expect(swarmReport("one")?.settled).toBe(false);
	status.emit({ runId: "B", status: "done" });
	expect(swarmReport("one")?.settled).toBe(true);
});

function deferStop() {
	let resolve!: () => void;
	let reject!: (e: Error) => void;
	host.stop = () =>
		new Promise<void>((ok, fail) => {
			resolve = ok;
			reject = fail;
		});
	const pending = call("swarm_stop", workspaceArgs);
	return { pending, resolve, reject };
}

it("refuses settlement during stop and leaves a rejected stop live and retryable", async () => {
	track();
	const stop = deferStop();
	expect(swarmReport("one")?.settled).toBe(false);
	await expect(call("swarm_summary", publication)).rejects.toThrow();
	await expect(call("swarm_message", message)).rejects.toThrow();
	stop.reject(new Error("timeout"));
	await expect(stop.pending).rejects.toThrow("timeout");
	expect(swarmReport("one")?.workers[0].state).toBe("running");
	await expect(call("swarm_summary", publication)).rejects.toThrow();
	const retry = deferStop();
	retry.resolve();
	await retry.pending;
	expect(swarmReport("one")?.workers[0].state).toBe("stopped");
	expect(swarmReport("one")?.settled).toBe(true);
});

it("keeps a pending stop unsettled even with a marker and preserves an intervening failure", async () => {
	track();
	const stop = deferStop();
	done("A", code);
	expect(swarmReport("one")?.settled).toBe(false);
	await expect(call("swarm_summary", publication)).rejects.toThrow();
	status.emit({ runId: "A", status: "error" });
	stop.resolve();
	await stop.pending;
	expect(swarmReport("one")?.workers[0]).toMatchObject({ state: "failed", completion: "reported" });
});

it("does not stop a replacement or another worker after authority changes", async () => {
	track();
	const stop = deferStop();
	replaced.emit({ fromRunId: "A", toRunId: "new" });
	revokeLeader("lead");
	stop.resolve();
	await expect(stop.pending).rejects.toThrow();
	expect(swarmReport("one")?.workers[0]).toMatchObject({ runId: "new", state: "running" });
});

it("invalidates only the affected summary on failure, preserving it through ordinary output", async () => {
	track();
	track("two", "B");
	done("A", code);
	done("B", code);
	await call("swarm_summary", publication);
	await call("swarm_summary", { ...publication, workspaceId: "two" });
	output.emit({ runId: "A", data: "redraw\n" });
	expect(trackedSwarm("one")?.summary).toBe("first");
	status.emit({ runId: "A", status: "error" });
	expect(trackedSwarm("one")?.summary).toBeUndefined();
	expect(trackedSwarm("two")?.summary).toBe("first");
	await call("swarm_summary", { ...publication, summary: "failed" });
	expect(trackedSwarm("one")?.summary).toBe("failed");
});

it("invalidates on a late complete marker, never on a fragment or duplicate", async () => {
	track();
	status.emit({ runId: "A", status: "done" });
	await call("swarm_summary", publication);
	output.emit({ runId: "A", data: `LAZIFY-SWARM-DONE ${code} OK` });
	expect(trackedSwarm("one")?.summary).toBe("first");
	output.emit({ runId: "A", data: "\n" });
	expect(trackedSwarm("one")?.summary).toBeUndefined();
	await call("swarm_summary", publication);
	done("A", code);
	expect(trackedSwarm("one")?.summary).toBe("first");
});

it("does not infer termination from a failed restart", async () => {
	track();
	replaced.emit({ fromRunId: "A", toRunId: null });
	expect(swarmReport("one")?.workers[0].state).toBe("running");
	await expect(call("swarm_summary", publication)).rejects.toThrow();
});
