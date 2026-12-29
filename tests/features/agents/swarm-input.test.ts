// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useMonitorPanels } from "@/features/agents/hooks/use-monitor-panels";
import { sendWorkerInput } from "@/features/agents/lib/swarm/swarm-input";
import { workerInstruction } from "@/features/agents/lib/swarm/swarm-plan";

vi.mock("@/shared/terminal", () => ({ onRunReplaced: () => () => {}, isRestarting: () => false }));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));

function events<T>() {
	const listeners = new Set<(event: T) => void>();
	return {
		subscribe(listener: (event: T) => void) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		emit(event: T) {
			for (const listener of listeners) listener(event);
		},
		count: () => listeners.size,
	};
}

const output = events<{ runId: string; data: string }>();
const status = events<{ runId: string; status: string }>();
const killed = events<{ runId: string }>();
const write = vi.fn();
const backlog = vi.fn(async (_runId: string) => ({ data: "", seq: 0 }));
const enable = "\x1b[?2004h";
const paste = (text: string) => `\x1b[200~${text.replaceAll("\n", "\r")}\x1b[201~`;

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("lazify", {
		listAgents: async () => [{ id: "codex", label: "Codex" }],
		listSessions: async () =>
			["existing", "new"].map((runId) => ({
				runId,
				scriptName: "Codex",
				projectPath: "/demo",
				projectName: "demo",
			})),
		openAgentTerminal: async () => ({ runId: "new" }),
		ptyWrite: write,
		ptyBacklog: backlog,
		onPtyData: output.subscribe,
		onScriptStatus: status.subscribe,
		onSessionKilled: killed.subscribe,
	});
});

afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	expect([output.count(), status.count(), killed.count()]).toEqual([0, 0, 0]);
});

it("submits two multiline worker prompts once each, including a slow worker and a split mode sequence", async () => {
	const alpha = workerInstruction("Smoke", "Acknowledge only", { name: "Alpha", scope: "src" }, "aaaaaaaaaaaaaaaa");
	const beta = workerInstruction("Smoke", "Acknowledge only", { name: "Beta", scope: "tests" }, "bbbbbbbbbbbbbbbb");
	backlog.mockResolvedValueOnce({ data: enable, seq: 1 });
	sendWorkerInput("A", alpha, true);
	sendWorkerInput("B", beta, true);
	output.emit({ runId: "lead", data: enable });
	await vi.advanceTimersByTimeAsync(700);
	expect(write.mock.calls).toEqual([["A", paste(alpha)]]);
	output.emit({ runId: "A", data: alpha });
	await vi.advanceTimersByTimeAsync(1000);
	expect(write.mock.calls).toEqual([
		["A", paste(alpha)],
		["A", "\r"],
	]);
	output.emit({ runId: "B", data: "\x1b[?20" });
	output.emit({ runId: "B", data: "04h" });
	await vi.advanceTimersByTimeAsync(700);
	expect(write.mock.calls.at(-1)).toEqual(["B", paste(beta)]);
	await vi.advanceTimersByTimeAsync(199);
	expect(write).toHaveBeenCalledTimes(3);
	await vi.runAllTimersAsync();
	expect(write.mock.calls).toEqual([
		["A", paste(alpha)],
		["A", "\r"],
		["B", paste(beta)],
		["B", "\r"],
	]);
});

it("cancels on exit before paste or kill between paste and Return", async () => {
	sendWorkerInput("A", "one", true);
	sendWorkerInput("B", "two", true);
	status.emit({ runId: "A", status: "done" });
	output.emit({ runId: "B", data: enable });
	await vi.advanceTimersByTimeAsync(700);
	killed.emit({ runId: "B" });
	await vi.runAllTimersAsync();
	expect(write.mock.calls).toEqual([["B", paste("two")]]);
});

it("keeps follow-up content inside one paste and submits separately", async () => {
	backlog.mockResolvedValueOnce({ data: enable, seq: 2 });
	sendWorkerInput("A", "one\r\ntwo\x1b[201~", false);
	await vi.runAllTimersAsync();
	expect(write.mock.calls).toEqual([
		["A", paste("one\ntwo[201~")],
		["A", "\r"],
	]);
});

it("still pastes when a long session's history no longer holds the paste mode", async () => {
	backlog.mockResolvedValueOnce({ data: "x".repeat(200_000), seq: 3 });
	void sendWorkerInput("A", "one\ntwo", false);
	await vi.advanceTimersByTimeAsync(0);
	expect(write).toHaveBeenCalledExactlyOnceWith("A", "\x1b[200~one\rtwo\x1b[201~");
	await vi.advanceTimersByTimeAsync(200);
	expect(write).toHaveBeenLastCalledWith("A", "\r");
});

it("uses plain input when bracketed paste is disabled and keeps Return separate", async () => {
	backlog.mockResolvedValueOnce({ data: enable + "\x1b[?2004l", seq: 3 });
	sendWorkerInput("A", "hello", true);
	await vi.runAllTimersAsync();
	expect(write.mock.calls).toEqual([
		["A", "hello"],
		["A", "\r"],
	]);
});

it("only injects for a fresh monitor launch and never replays on sync or remount", async () => {
	const monitor = renderHook(() => useMonitorPanels());
	backlog.mockResolvedValueOnce({ data: enable, seq: 1 });
	await act(async () => {
		await monitor.result.current.start({
			kind: "agent",
			sourceId: "codex",
			projectPath: "/demo",
			instruction: "acknowledge only",
		});
		await monitor.result.current.sync();
		await vi.advanceTimersByTimeAsync(1000);
	});
	monitor.unmount();
	const again = renderHook(() => useMonitorPanels());
	await act(async () => {
		await again.result.current.sync();
		await vi.runAllTimersAsync();
	});
	expect(write.mock.calls).toEqual([
		["new", paste("acknowledge only")],
		["new", "\r"],
	]);
});

it("sends the task to the attached lead once and cancels a delayed follow-up after expiration", async () => {
	const { reserveLeader, clearLeaders, isCurrentLeader } = await import("@/features/agents/lib/swarm/swarm-leaders");
	const reservation = reserveLeader("synthetic", "codex");
	const launch = Object.assign(() => ({ args: [], env: {} }), {
		agentId: "codex",
		attach: reservation.bind,
		cancel: reservation.cancel,
	});
	const monitor = renderHook(() => useMonitorPanels());
	await act(async () => {
		await monitor.result.current.start({
			kind: "agent",
			sourceId: "codex",
			projectPath: "/demo",
			instruction: "delegate",
			swarmLead: launch,
		});
		await monitor.result.current.sync();
		await vi.runAllTimersAsync();
	});
	const { leaderFor } = await import("@/features/agents/lib/swarm/swarm-leaders");
	const owner = leaderFor("new")!;
	expect(owner).toBeDefined();
	sendWorkerInput("new", "late", false, () => isCurrentLeader(owner));
	clearLeaders();
	monitor.unmount();
	const again = renderHook(() => useMonitorPanels());
	await act(async () => {
		await again.result.current.sync();
		await vi.runAllTimersAsync();
	});
	expect(write.mock.calls).toEqual([
		["new", "delegate"],
		["new", "\r"],
	]);
});
