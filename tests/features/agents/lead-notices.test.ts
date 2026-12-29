import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { queueLeadNotice } from "@/features/agents/lib/swarm/lead-notices";
import { clearLeaders, reserveLeader, type Leader } from "@/features/agents/lib/swarm/swarm-leaders";
import { trackSwarm } from "@/features/agents/lib/swarm/swarm-runs";
import { leadLaunch, setSwarmHost, startSwarmServer, stopSwarmServer } from "@/features/agents/lib/swarm/swarm-server";
import { trackUnsentText } from "@/platform/unsent-text";

vi.mock("@/platform/agent-server", () => ({
	startAgentServer: vi.fn(async () => 8899),
	stopAgentServer: vi.fn(async () => undefined),
}));

let leader: Leader;
const send = vi.fn(async (_text: string): Promise<unknown> => true);
const type = (data: string) => trackUnsentText("lead", data);
const notify = (text: string) => void queueLeadNotice(leader, text, send);
const sent = () => send.mock.calls.map(([text]) => text);

beforeEach(() => {
	vi.useFakeTimers();
	leader = reserveLeader("key", "claude").bind("lead", "/w/demo")!;
});
afterEach(async () => {
	type("\x03");
	clearLeaders();
	await vi.runAllTimersAsync();
	send.mockReset().mockResolvedValue(true);
	vi.useRealTimers();
});

it("sends straight away when nothing is being typed", () => {
	notify("A");
	expect(sent()).toEqual(["A"]);
});

it("holds notices during a draft and sends each once, in order, after it is submitted", async () => {
	type("half a thought");
	notify("A");
	notify("B");
	await vi.advanceTimersByTimeAsync(600_000);
	expect(sent()).toEqual([]);
	type("\r");
	expect(sent()).toEqual([]);
	await vi.advanceTimersByTimeAsync(400);
	expect(sent()).toEqual(["A", "B"]);
});

it("keeps holding when typing resumes before the notice goes out", async () => {
	type("first");
	notify("A");
	type("\r");
	await vi.advanceTimersByTimeAsync(200);
	type("second");
	await vi.advanceTimersByTimeAsync(10_000);
	expect(sent()).toEqual([]);
	type("\r");
	await vi.advanceTimersByTimeAsync(400);
	expect(sent()).toEqual(["A"]);
});

it("holds the second notice when typing starts after the first", async () => {
	send.mockImplementationOnce(async () => type("wait"));
	notify("A");
	notify("B");
	await vi.advanceTimersByTimeAsync(10_000);
	expect(sent()).toEqual(["A"]);
	type("\r");
	await vi.advanceTimersByTimeAsync(400);
	expect(sent()).toEqual(["A", "B"]);
});

it("goes on after a failed send", async () => {
	send.mockRejectedValueOnce(new Error("gone"));
	notify("A");
	notify("B");
	await vi.advanceTimersByTimeAsync(0);
	expect(sent()).toEqual(["A", "B"]);
});

it("drops what is held when the lead ends", async () => {
	type("half a thought");
	notify("A");
	clearLeaders();
	type("\r");
	await vi.runAllTimersAsync();
	expect(sent()).toEqual([]);
});

it("holds a real worker notice until the lead's draft is submitted", async () => {
	const exits = new Set<(event: object) => void>();
	const none = () => () => undefined;
	vi.stubGlobal("lazify", {
		onPtyData: none,
		onSessionKilled: none,
		onAgentAttention: none,
		onAgentDone: none,
		onScriptStatus: (listener: (event: object) => void) => {
			exits.add(listener);
			return () => exits.delete(listener);
		},
	});
	const write = vi.fn(async (_runId: string, _text: string) => true);
	setSwarmHost({ write } as never);
	clearLeaders();
	await startSwarmServer();
	const launch = leadLaunch("claude");
	launch();
	trackSwarm({ workspaceId: "s", projectPath: "/w/demo", operation: "Op", leader: launch.attach("lead", "/w/demo") }, [
		{ name: "A", scope: "a", runId: "worker" },
	]);

	type("half a thought");
	for (const exit of [...exits]) exit({ runId: "worker", status: "done", exitCode: 0 });
	await vi.advanceTimersByTimeAsync(5_000);
	expect(write).not.toHaveBeenCalled();
	type("\r");
	await vi.advanceTimersByTimeAsync(400);
	expect(write).toHaveBeenCalledTimes(1);
	expect(write.mock.calls[0][1]).toContain('Worker "A" is done');

	await stopSwarmServer();
	setSwarmHost(null);
	vi.unstubAllGlobals();
});
