// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { swarmMcpHandler } from "@/features/agents/lib/swarm/swarm-mcp";
import { COMPLETION_MARKER } from "@/features/agents/lib/swarm/swarm-plan";
import {
	BLOCKED_MARKER,
	closableWhenSettled,
	forgetRuns,
	onSwarmSettled,
	rearmNotice,
	runOf,
	swarmReport,
	trackSwarm,
	watchRuns,
	readRun,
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
const blocked = (code: string, need = "src/api.ts, it owns the route table") => `${BLOCKED_MARKER} ${code} ${need}\n`;

const worker = (name: string, runId: string, completionCode?: string) => ({ name, scope: name, runId, completionCode });
const reportOf = (runId: string) => swarmReport("swarm-1")?.workers.find((entry) => entry.runId === runId);

const handle = swarmMcpHandler("t", {} as SwarmHost, () => undefined);
async function tool(name: string, args: object) {
	const response = await handle({
		method: "POST",
		path: "/swarm-mcp",
		headers: { Authorization: "Bearer t" },
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
	});
	const result = JSON.parse(response.body).result;
	return { isError: result.isError as boolean, text: result.content[0].text as string };
}
const wait = async (args: object = {}) => {
	const { text } = await tool("swarm_wait", { workspaceId: "swarm-1", ...args });
	return JSON.parse(text);
};

beforeEach(() => {
	localStorage.clear();
	for (const name of ["onPtyData", "onScriptStatus", "onSessionKilled", "onAgentAttention"]) listeners[name]?.clear();
	globalThis.lazify = {
		onPtyData: on("onPtyData"),
		onScriptStatus: on("onScriptStatus"),
		onSessionKilled: on("onSessionKilled"),
		onAgentAttention: on("onAgentAttention"),
	} as never;
	watchRuns();
	trackSwarm(SPACE, [worker("A", "run-a", CODE_A), worker("B", "run-b", CODE_B)]);
});

afterEach(() => {
	forgetRuns();
	vi.useRealTimers();
});

describe("swarm_wait", () => {
	it("is listed as a tool", async () => {
		const response = await handle({
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: "Bearer t" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
		});
		const names = JSON.parse(response.body).result.tools.map((entry: { name: string }) => entry.name);
		expect(names).toContain("swarm_wait");
	});

	it("returns within a second of the last worker reporting, with the swarm_status shape", async () => {
		vi.useFakeTimers();
		let result: Awaited<ReturnType<typeof wait>> | undefined;
		void wait().then((value) => (result = value));
		await vi.advanceTimersByTimeAsync(5_000);
		output("run-a", done(CODE_A));
		await vi.advanceTimersByTimeAsync(1_000);
		expect(result).toBeUndefined();
		output("run-b", done(CODE_B));
		await vi.advanceTimersByTimeAsync(1_000);
		expect(result).toMatchObject({
			reason: "settled",
			settled: true,
			workspaceId: "swarm-1",
			workers: [{ completion: "reported" }, { completion: "reported" }],
		});
	});

	it("returns settled at once when the swarm already settled", async () => {
		vi.useFakeTimers();
		output("run-a", done(CODE_A));
		output("run-b", done(CODE_B));
		let result: Awaited<ReturnType<typeof wait>> | undefined;
		void wait().then((value) => (result = value));
		await vi.advanceTimersByTimeAsync(0);
		expect(result).toMatchObject({ reason: "settled", settled: true });
	});

	it("returns timeout after the default 30 seconds when nothing changes", async () => {
		vi.useFakeTimers();
		let result: Awaited<ReturnType<typeof wait>> | undefined;
		void wait().then((value) => (result = value));
		await vi.advanceTimersByTimeAsync(29_000);
		expect(result).toBeUndefined();
		await vi.advanceTimersByTimeAsync(1_100);
		expect(result).toMatchObject({ reason: "timeout", settled: false });
	});

	it("honours a shorter timeoutSeconds", async () => {
		vi.useFakeTimers();
		let result: Awaited<ReturnType<typeof wait>> | undefined;
		void wait({ timeoutSeconds: 5 }).then((value) => (result = value));
		await vi.advanceTimersByTimeAsync(5_100);
		expect(result).toMatchObject({ reason: "timeout" });
	});

	it("never blocks past 60 seconds, however long the caller asks", async () => {
		vi.useFakeTimers();
		let result: Awaited<ReturnType<typeof wait>> | undefined;
		void wait({ timeoutSeconds: 3_600 }).then((value) => (result = value));
		await vi.advanceTimersByTimeAsync(59_000);
		expect(result).toBeUndefined();
		await vi.advanceTimersByTimeAsync(1_100);
		expect(result).toMatchObject({ reason: "timeout" });
	});

	it("returns blocked as soon as a worker reports it needs something", async () => {
		vi.useFakeTimers();
		let result: Awaited<ReturnType<typeof wait>> | undefined;
		void wait().then((value) => (result = value));
		await vi.advanceTimersByTimeAsync(2_000);
		output("run-a", blocked(CODE_A, "src/api.ts for the route table"));
		await vi.advanceTimersByTimeAsync(1_000);
		expect(result).toMatchObject({
			reason: "blocked",
			settled: false,
			workers: [{ blocked: { need: "src/api.ts for the route table" } }, {}],
		});
	});
});

describe("redraw-heavy transcripts", () => {
	const frames = (count: number) => {
		const spinner = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
		let raw = "";
		for (let i = 0; i < count; i++) {
			raw += `\x1b[2K\r\x1b[36m${spinner[i % spinner.length]}\x1b[0m Thinking… (${i}s · esc to interrupt)`;
			if (i % 5 === 0) raw += "\r\nReading src/features/agents/lib/swarm/swarm-runs.ts and the files around it\r\n";
		}
		return raw;
	};

	it("reads at under a tenth of the raw size and still contains the report", () => {
		const raw = `${frames(600)}\r\n${done(CODE_A, "Added the API")}`;
		for (let i = 0; i < raw.length; i += 200) output("run-a", raw.slice(i, i + 200));
		const run = runOf("swarm-1", "run-a");
		if (!run) throw new Error("run-a isn't tracked");
		const page = readRun(run, 0);
		expect(page.text.length).toBeLessThan(raw.length / 10);
		expect(page.text).toContain(`${COMPLETION_MARKER} ${CODE_A} Added the API`);
		expect(reportOf("run-a")?.completion).toBe("reported");
	});

	it("rebuilds rows a TUI repaints cell by cell instead of reading the fragments", () => {
		output(
			"run-a",
			"\x1b[2J\x1b[1;1H⏺ Reading docs/features/swarm-leadership.md" +
				"\x1b[3;1H✻ Waddling… 4\x1b[3;14H5\x1b[3;14H7" +
				"\x1b[5;1H❯ " +
				"\x1b[1;3HR\x1b[1;3HR" +
				"\x1b[7;1H⏺ Reading docs/features/swarm-wait.md",
		);
		const run = runOf("swarm-1", "run-a");
		if (!run) throw new Error("run-a isn't tracked");
		const text = readRun(run, 0).text;
		expect(text).toContain("Reading docs/features/swarm-leadership.md");
		expect(text).toContain("Reading docs/features/swarm-wait.md");
		expect(text).not.toMatch(/Waddling|[A-Za-z] [a-z] [a-z]/);
		expect(reportOf("run-a")?.currentStep).toBe("⏺ Reading docs/features/swarm-wait.md");
	});

	it("keeps cursors as offsets into what is kept", () => {
		output("run-a", `${frames(50)}\r\nfirst\r\n`);
		const run = runOf("swarm-1", "run-a");
		if (!run) throw new Error("run-a isn't tracked");
		const first = readRun(run, 0);
		output("run-a", "second\r\n");
		const next = readRun(run, first.cursor);
		expect(next.text).toContain("second");
		expect(next.text).not.toContain("first");
	});
});

describe("a completion line wrapped across terminal lines", () => {
	const sentence =
		"Added the swarm_wait tool, the blocked marker and the cleaner transcript output to the swarm server.";

	it("yields the whole summary from three wrapped rows", () => {
		const head = `${COMPLETION_MARKER} ${CODE_A} `;
		output(
			"run-a",
			`${head}Added the swarm_wait tool, the\r\nblocked marker and the cleaner transcript\r\noutput to the swarm server.\r\n\r\nnext prompt`,
		);
		expect(reportOf("run-a")).toMatchObject({ completion: "reported", completionSummary: sentence });
	});

	it("yields the whole summary from cursor-positioned rows", () => {
		output(
			"run-a",
			`\x1b[9;1H• ${COMPLETION_MARKER} ${CODE_A} Added the swarm_wait tool, the` +
				"\x1b[10;3Hblocked marker and the cleaner transcript" +
				"\x1b[11;3Houtput to the swarm server." +
				"\x1b[13;1H› Ask anything",
		);
		expect(reportOf("run-a")).toMatchObject({ completion: "reported", completionSummary: sentence });
	});

	it("stops at 500 characters", () => {
		output("run-a", `${COMPLETION_MARKER} ${CODE_A} ${"word ".repeat(200)}\r\n\r\n`);
		const summary = reportOf("run-a")?.completionSummary ?? "";
		expect(summary.length).toBeLessThanOrEqual(500);
		expect(summary.length).toBeGreaterThan(400);
	});

	it("keeps reading across the blank rows a TUI draws between wrapped rows", () => {
		output(
			"run-a",
			`⏺ ${COMPLETION_MARKER} ${CODE_A} I read the two named docs and wrote a\r\n \r\nthree-line summary of swarm_wait and swarm_release to\r\n\r\n  docs/notes.md.\r\n\r\n❯ \r\n`,
		);
		expect(reportOf("run-a")?.completionSummary).toBe(
			"I read the two named docs and wrote a three-line summary of swarm_wait and swarm_release to docs/notes.md.",
		);
	});

	it("does not run past the first blank line", () => {
		output("run-a", `${COMPLETION_MARKER} ${CODE_A} All done.\r\n\r\nSomething else entirely\r\n`);
		expect(reportOf("run-a")?.completionSummary).toBe("All done.");
	});
});

describe("currentStep", () => {
	it("skips prompts, status hints and fragments, keeping the last readable row", () => {
		output("run-a", "Editing src/api.ts\r\nn 7 20\r\n❯ \r\n← for agents\r\n");
		expect(reportOf("run-a")?.currentStep).toBe("Editing src/api.ts");
	});

	it("skips the footer link and the resume line", () => {
		output("run-a", "Editing src/api.ts\r\nclau.de/web\r\nclaude --resume 46763b4e\r\n");
		expect(reportOf("run-a")?.currentStep).toBe("Editing src/api.ts");
	});
});

describe("a settled swarm", () => {
	it("is announced once, only after every worker has reported", () => {
		const settled = vi.fn();
		const stop = onSwarmSettled(settled);
		output("run-a", done(CODE_A));
		expect(settled).not.toHaveBeenCalled();
		expect(closableWhenSettled("swarm-1")).toEqual([]);
		output("run-b", done(CODE_B));
		output("run-b", "more output\r\n");
		expect(settled).toHaveBeenCalledTimes(1);
		expect(settled).toHaveBeenCalledWith("swarm-1");
		expect(closableWhenSettled("swarm-1").map((run) => run.runId)).toEqual(["run-a", "run-b"]);
		stop();
	});

	it("is not settled while a worker is blocked, so nothing closes", () => {
		const settled = vi.fn();
		const stop = onSwarmSettled(settled);
		output("run-a", done(CODE_A));
		output("run-b", blocked(CODE_B));
		expect(settled).not.toHaveBeenCalled();
		expect(closableWhenSettled("swarm-1")).toEqual([]);
		stop();
	});

	it("is announced again after a worker is reused and finishes again", () => {
		const settled = vi.fn();
		const stop = onSwarmSettled(settled);
		output("run-a", done(CODE_A));
		output("run-b", done(CODE_B));
		const run = runOf("swarm-1", "run-a");
		if (!run) throw new Error("run-a isn't tracked");
		run.completion = null;
		run.completionCode = "eeee5555ffff6666";
		rearmNotice(run);
		output("run-a", "working again\r\n");
		expect(closableWhenSettled("swarm-1")).toEqual([]);
		output("run-a", done("eeee5555ffff6666", "second pass"));
		expect(settled).toHaveBeenCalledTimes(2);
		stop();
	});
});

describe("a blocked worker", () => {
	it("shows blocked.need and keeps the swarm unsettled", () => {
		output("run-a", blocked(CODE_A, "src/api.ts, it owns the route table"));
		expect(reportOf("run-a")?.blocked).toEqual({ need: "src/api.ts, it owns the route table" });
		expect(reportOf("run-b")?.blocked).toBeUndefined();
		output("run-b", done(CODE_B));
		expect(swarmReport("swarm-1")?.settled).toBe(false);
	});

	it("is not settled even when the blocked worker has also gone idle", () => {
		output("run-a", blocked(CODE_A));
		emit("onAgentAttention", { runId: "run-a", waiting: true });
		output("run-b", done(CODE_B));
		expect(swarmReport("swarm-1")?.settled).toBe(false);
	});

	it("is cleared by a later completion, which settles the swarm", () => {
		output("run-a", blocked(CODE_A));
		output("run-b", done(CODE_B));
		output("run-a", done(CODE_A, "worked around it"));
		expect(reportOf("run-a")).toMatchObject({ completion: "reported", completionSummary: "worked around it" });
		expect(reportOf("run-a")?.blocked).toBeUndefined();
		expect(swarmReport("swarm-1")?.settled).toBe(true);
	});

	it("is cleared by a message from the lead", async () => {
		const written: string[] = [];
		const lead = swarmMcpHandler(
			"t",
			{ write: async (_id: string, text: string) => written.push(text) > 0 } as unknown as SwarmHost,
			() => undefined,
		);
		output("run-a", blocked(CODE_A));
		expect(reportOf("run-a")?.blocked).toBeDefined();
		const { pendingApprovals, answerApproval, subscribeApprovals } =
			await import("@/features/agents/lib/swarm/swarm-approval");
		const stop = subscribeApprovals(() => {
			const next = pendingApprovals()[0];
			if (!next) return;
			stop();
			answerApproval(next.id, "approved");
		});
		await lead({
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: "Bearer t" },
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "tools/call",
				params: {
					name: "swarm_message",
					arguments: { workspaceId: "swarm-1", runId: "run-a", message: "use src/api2.ts" },
				},
			}),
		});
		expect(written[0]).toMatch(/^use src\/api2\.ts/);
		expect(reportOf("run-a")?.blocked).toBeUndefined();
	});

	it.each([
		["no code", `${BLOCKED_MARKER} <code> need a file\n`],
		["another worker's code", blocked(CODE_B)],
		["a code that only starts the same", `${BLOCKED_MARKER} ${CODE_A}ff need a file\n`],
		["a quote", `> ${blocked(CODE_A)}`],
		["a list item", `- ${blocked(CODE_A)}`],
		["a code span", `\`${BLOCKED_MARKER} ${CODE_A}\`\n`],
		["an example in a sentence", `For example, print ${BLOCKED_MARKER} ${CODE_A} when stuck\n`],
	])("ignores a forged marker: %s", (_label, text) => {
		output("run-a", text);
		expect(reportOf("run-a")?.blocked).toBeUndefined();
		output("run-a", done(CODE_A));
		output("run-b", done(CODE_B));
		expect(swarmReport("swarm-1")?.settled).toBe(true);
	});

	it("does nothing for a worker that was never given a code", () => {
		forgetRuns();
		watchRuns();
		trackSwarm(SPACE, [worker("A", "run-a")]);
		output("run-a", blocked(CODE_A));
		expect(reportOf("run-a")?.blocked).toBeUndefined();
	});
});

describe("reusing and releasing finished workers", () => {
	const approveNext = async () => {
		const { pendingApprovals, answerApproval, subscribeApprovals } =
			await import("@/features/agents/lib/swarm/swarm-approval");
		const stop = subscribeApprovals(() => {
			const next = pendingApprovals()[0];
			if (!next) return;
			stop();
			answerApproval(next.id, "approved");
		});
	};
	const lead = (host: Partial<SwarmHost>) => {
		const call = swarmMcpHandler("t", host as SwarmHost, () => undefined);
		return async (name: string, args: object) => {
			const response = await call({
				method: "POST",
				path: "/swarm-mcp",
				headers: { Authorization: "Bearer t" },
				body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
			});
			const result = JSON.parse(response.body).result;
			return { isError: result.isError as boolean, text: result.content[0].text as string };
		};
	};

	it("marks a worker that reported as reusable, and only that one", () => {
		output("run-a", done(CODE_A));
		expect(reportOf("run-a")).toMatchObject({ completion: "reported", reusable: true });
		expect(reportOf("run-b")?.reusable).toBeFalsy();
	});

	it("makes a worker live again after a swarm_message follow-up", async () => {
		const write = vi.fn(async () => true);
		const call = lead({ write });
		output("run-a", done(CODE_A));
		await approveNext();
		await call("swarm_message", { workspaceId: "swarm-1", runId: "run-a", message: "also add tests" });
		expect(write).toHaveBeenCalledOnce();
		expect(reportOf("run-a")).toMatchObject({ completion: "pending" });
		expect(reportOf("run-a")?.reusable).toBeFalsy();
		expect(swarmReport("swarm-1")?.settled).toBe(false);
	});

	it("refuses to release a worker that has not reported, and cuts nothing off", async () => {
		const release = vi.fn(async () => undefined);
		const call = lead({ release });
		const refused = await call("swarm_release", { workspaceId: "swarm-1", runId: "run-b" });
		expect(refused.isError).toBe(true);
		expect(release).not.toHaveBeenCalled();
		expect(reportOf("run-b")?.state).toBe("running");
	});

	it("releases a worker that reported through the host and shows it released", async () => {
		const release = vi.fn(async () => undefined);
		const call = lead({ release });
		output("run-a", done(CODE_A));
		const released = await call("swarm_release", { workspaceId: "swarm-1", runId: "run-a" });
		expect(released.isError).toBeFalsy();
		expect(release).toHaveBeenCalledExactlyOnceWith("run-a");
		expect(reportOf("run-a")).toMatchObject({ state: "released" });
		expect(reportOf("run-a")?.reusable).toBeFalsy();
		expect(reportOf("run-b")?.state).toBe("running");
	});

	it("releases every worker that reported when no runId is given", async () => {
		const release = vi.fn(async () => undefined);
		const call = lead({ release });
		output("run-a", done(CODE_A));
		await call("swarm_release", { workspaceId: "swarm-1" });
		expect(release.mock.calls).toEqual([["run-a"]]);
		expect(reportOf("run-b")?.state).toBe("running");
	});

	it("never releases on its own: a swarm that settled keeps its workers", () => {
		output("run-a", done(CODE_A));
		output("run-b", done(CODE_B));
		expect(swarmReport("swarm-1")).toMatchObject({
			settled: true,
			workers: [
				{ state: "running", reusable: true },
				{ state: "running", reusable: true },
			],
		});
	});
});
