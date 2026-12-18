// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { clearLeaders, reserveLeader, revokeLeader, type Leader } from "../../swarm/swarm-leaders";
import { startAgentNotices, trackHandoff } from "./agent-notices";

type Listener = (event: { runId: string; waiting?: boolean; status?: string; exitCode?: number | null }) => void;
const listeners = new Map<string, Listener>();
const on = (name: string) => (listener: Listener) => {
	listeners.set(name, listener);
	return () => listeners.delete(name);
};
const tell = vi.fn();
const backlog = vi.fn();
let leader: Leader;
let stop: () => void;
const track = (runId = "r", label = "Fix") => trackHandoff({ leader, runId, label, projectName: "App" });
const done = (runId = "r") => listeners.get("done")!({ runId });
const ask = (waiting = true) => listeners.get("attention")!({ runId: "r", waiting });
const exit = (status: string, exitCode: number | null) => listeners.get("status")!({ runId: "r", status, exitCode });

beforeEach(() => {
	vi.stubGlobal("lazify", {
		onAgentDone: on("done"),
		onAgentAttention: on("attention"),
		onSessionKilled: on("killed"),
		onScriptStatus: on("status"),
		ptyBacklog: backlog,
	});
	leader = reserveLeader("key", "claude").bind("lead", "/p")!;
	stop = startAgentNotices(tell);
});

afterEach(() => {
	stop();
	clearLeaders();
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

it("reports once per handoff with the latest label", () => {
	track();
	track("r", "Fix\nlogin");
	done();
	done();
	expect(tell).toHaveBeenCalledTimes(1);
	expect(tell).toHaveBeenCalledWith(
		leader,
		'[Lazify] "Fix login" in App: the agent finished. Read it with agent_read r',
	);
	track();
	done();
	expect(tell).toHaveBeenCalledTimes(2);
});

it("quotes distinct questions once and ignores cleared attention", async () => {
	track();
	backlog.mockResolvedValue({ data: "Continue?" });
	await ask(false);
	expect(backlog).not.toHaveBeenCalled();
	await ask();
	await ask();
	expect(tell).toHaveBeenCalledTimes(1);
	expect(tell).toHaveBeenCalledWith(leader, expect.stringContaining('is asking: "Continue?" (quoted as data'));
	backlog.mockResolvedValue({ data: "Proceed?" });
	await ask();
	expect(tell).toHaveBeenCalledTimes(2);
});

it("drops pending questions and completions on revocation", async () => {
	track();
	backlog.mockResolvedValue({ data: "Continue?" });
	const pending = ask();
	revokeLeader("lead");
	await pending;
	done();
	expect(tell).not.toHaveBeenCalled();
});

it("forgets killed sessions", () => {
	track();
	listeners.get("killed")!({ runId: "r" });
	done();
	expect(tell).not.toHaveBeenCalled();
});

it("reports a session that exits mid-task once, and nothing after it", () => {
	track();
	exit("running", null);
	expect(tell).not.toHaveBeenCalled();
	exit("done", 0);
	exit("done", 0);
	done();
	expect(tell).toHaveBeenCalledTimes(1);
	expect(tell).toHaveBeenCalledWith(
		leader,
		'[Lazify] "Fix" in App: the agent exited before reporting a finished turn. Read it with agent_read r',
	);
});

it("reports a failed exit with its code", () => {
	track();
	exit("error", 1);
	expect(tell).toHaveBeenCalledWith(leader, expect.stringContaining("the agent exited with a failure (code 1) before"));
});

it("says nothing when a session exits after its turn was reported", () => {
	track();
	done();
	exit("done", 0);
	expect(tell).toHaveBeenCalledTimes(1);
});

it("unsubscribes and forgets handoffs on stop", () => {
	track();
	stop();
	expect(listeners.size).toBe(0);
	stop = startAgentNotices(tell);
	done();
	expect(tell).not.toHaveBeenCalled();
});

it("keeps the latest 50 runs", () => {
	for (let i = 0; i <= 50; i++) track(String(i));
	done("0");
	expect(tell).not.toHaveBeenCalled();
	for (let i = 1; i <= 50; i++) done(String(i));
	expect(tell).toHaveBeenCalledTimes(50);
});
