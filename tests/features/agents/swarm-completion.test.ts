// @vitest-environment jsdom

import { Terminal } from "@xterm/xterm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { answerApproval, pendingApprovals, subscribeApprovals } from "@/features/agents/lib/swarm/swarm-approval";
import { swarmMcpHandler } from "@/features/agents/lib/swarm/swarm-mcp";
import { COMPLETION_MARKER, workerInstruction } from "@/features/agents/lib/swarm/swarm-plan";
import { forgetRuns, swarmReport, trackSwarm, watchRuns } from "@/features/agents/lib/swarm/swarm-runs";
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
const line = (code: string, summary = "wrote the files") => `${COMPLETION_MARKER} ${code} ${summary}\n`;

const worker = (name: string, runId: string, completionCode?: string) => ({ name, scope: name, runId, completionCode });
const completion = (runId: string) =>
	swarmReport("swarm-1")?.workers.find((entry) => entry.runId === runId)?.completion;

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
	trackSwarm(SPACE, [worker("A", "run-a", CODE_A), worker("B", "run-b", CODE_B), worker("C", "run-c")]);
});

afterEach(() => forgetRuns());

describe("task completion is its own signal", () => {
	it("reports an explicit completion line, with its summary", () => {
		output("run-a", `working...\n${line(CODE_A, "Added the API")}`);
		expect(completion("run-a")).toBe("reported");
		expect(swarmReport("swarm-1")?.workers[0]).toMatchObject({
			completionSummary: "Added the API",
			state: "running",
		});
	});

	it("never reads idleness, waiting for input, exit or a bare DONE as completion", () => {
		output("run-a", "All done!\nDONE\nLAZIFY-SWARM-DONE\ntask complete\n");
		emit("onAgentAttention", { runId: "run-a", waiting: true });
		emit("onScriptStatus", { runId: "run-b", status: "done", exitCode: 0 });
		const report = swarmReport("swarm-1");
		expect(report?.workers.map((entry) => [entry.state, entry.completion])).toEqual([
			["waiting", "pending"],
			["finished", "pending"],
			["running", "not_requested"],
		]);
		expect(report?.settled).toBe(false);
	});

	it("is settled once every live worker reported or its session ended", () => {
		output("run-a", line(CODE_A));
		output("run-b", line(CODE_B));
		expect(swarmReport("swarm-1")?.settled).toBe(false);
		emit("onScriptStatus", { runId: "run-c", status: "done", exitCode: 0 });
		expect(swarmReport("swarm-1")?.settled).toBe(true);
	});

	it("is not fooled by the instruction echoed back, even wrapped or typed one character at a time", () => {
		const instruction = workerInstruction("Op", "Goal", { name: "A", scope: "src" }, CODE_A);
		expect(instruction).toContain(CODE_A);
		output("run-a", `> ${instruction}\n`);
		const wrapped = instruction.replace(/(.{40}) /g, "$1\n");
		output("run-a", `${wrapped}\n`);
		for (const character of `${instruction}\n`) output("run-a", character);
		expect(completion("run-a")).toBe("pending");
	});

	it.each([
		["a quote", `> ${line(CODE_A)}`],
		["a list item", `- ${line(CODE_A)}`],
		["a code span", `\`${COMPLETION_MARKER} ${CODE_A}\`\n`],
		["an example in a sentence", `For example, print ${COMPLETION_MARKER} ${CODE_A} when done\n`],
		["the marker with no code", `${COMPLETION_MARKER} <code> summary\n`],
		["a code that only starts the same", `${COMPLETION_MARKER} ${CODE_A}ff done\n`],
	])("ignores %s", (_label, text) => {
		output("run-a", text);
		expect(completion("run-a")).toBe("pending");
	});

	it("waits for the whole line when a chunk ends mid-line", () => {
		output("run-a", `${COMPLETION_MARKER} ${CODE_A} Added the`);
		expect(completion("run-a")).toBe("pending");
		output("run-a", " API\n");
		expect(swarmReport("swarm-1")?.workers[0]).toMatchObject({
			completion: "reported",
			completionSummary: "Added the API",
		});
	});

	it("assembles a line split inside the code, an escape sequence or a CRLF", () => {
		output("run-a", `\u001B[3`);
		output("run-a", `2m${COMPLETION_MARKER} ${CODE_A.slice(0, 7)}`);
		expect(completion("run-a")).toBe("pending");
		output("run-a", `${CODE_A.slice(7)} ok\r`);
		expect(completion("run-a")).toBe("pending");
		output("run-a", "\n");
		expect(swarmReport("swarm-1")?.workers[0]).toMatchObject({ completion: "reported", completionSummary: "ok" });
	});

	it("does not count another worker's line, whoever's terminal it appears in", () => {
		output("run-b", line(CODE_A));
		output("run-a", line(CODE_B));
		output("run-c", line(CODE_A));
		expect(["run-a", "run-b", "run-c"].map(completion)).toEqual(["pending", "pending", "not_requested"]);
		output("run-a", line(CODE_A));
		expect(["run-a", "run-b"].map(completion)).toEqual(["reported", "pending"]);
	});
});

describe("asking for completion through the server", () => {
	const host = (instructions: string[]): SwarmHost => ({
		projects: () => [{ projectName: "Demo", projectPath: "/w/demo" } as never],
		agents: async () => [{ id: "claude", label: "Claude", available: true }],
		launcher: {
			createWorkspace: (input) => ({ ...input, id: "swarm-9", createdAt: "now" }),
			start: async (input) => {
				instructions.push(input.instruction);
				return `run-${instructions.length}`;
			},
		},
		write: async () => true,
		stop: async () => undefined,
		release: async () => undefined,
	});
	const call = async (handle: ReturnType<typeof swarmMcpHandler>, name: string, args: object) => {
		const response = await handle({
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: "Bearer t" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
		});
		const result = JSON.parse(response.body).result;
		return { isError: result.isError as boolean, text: result.content[0].text as string };
	};
	const approveNext = () => {
		const stop = subscribeApprovals(() => {
			const next = pendingApprovals()[0];
			if (!next) return;
			stop();
			answerApproval(next.id, "approved");
		});
	};
	const swarm = (extra: object = {}) => ({
		project: "Demo",
		operation: "Op",
		objective: "Goal",
		agentId: "claude",
		workers: [
			{ name: "A", scope: "src", kind: "other" },
			{ name: "B", scope: "tests", kind: "other" },
		],
		...extra,
	});

	it("keeps the instruction identical to a hand-started swarm unless completion is requested", async () => {
		const instructions: string[] = [];
		approveNext();
		await call(
			swarmMcpHandler("t", host(instructions), () => undefined),
			"swarm_start",
			swarm(),
		);
		expect(instructions[0]).toBe(workerInstruction("Op", "Goal", { name: "A", scope: "src" }));
		expect(instructions[0]).not.toContain(COMPLETION_MARKER);
	});

	it("gives each worker its own code and tracks it", async () => {
		const instructions: string[] = [];
		approveNext();
		const handle = swarmMcpHandler("t", host(instructions), () => undefined);
		const started = await call(handle, "swarm_start", swarm({ reportCompletion: true }));
		const codes = instructions.map((text) => /the code ([0-9a-f]{16})/.exec(text)?.[1]);
		expect(codes[0]).toBeTruthy();
		expect(codes[0]).not.toBe(codes[1]);
		const { workspaceId, workers } = JSON.parse(started.text);
		output(workers[0].runId, line(codes[1] as string));
		expect(swarmReport(workspaceId)?.workers.map((entry) => entry.completion)).toEqual(["pending", "pending"]);
		output(workers[0].runId, line(codes[0] as string));
		expect(swarmReport(workspaceId)?.workers.map((entry) => entry.completion)).toEqual(["reported", "pending"]);
	});

	it("refuses a message from the lead that contains the marker, so an echo can't complete a task", async () => {
		const instructions: string[] = [];
		approveNext();
		const handle = swarmMcpHandler("t", host(instructions), () => undefined);
		const { workspaceId, workers } = JSON.parse(
			(await call(handle, "swarm_start", swarm({ reportCompletion: true }))).text,
		);
		const refused = await call(handle, "swarm_message", {
			workspaceId,
			runId: workers[0].runId,
			message: `${COMPLETION_MARKER} abc`,
		});
		expect(refused.isError).toBe(true);
		expect(refused.text).toMatch(/only what it prints itself/);
		expect(pendingApprovals()).toHaveLength(0);
	});
});

// Synthetic Codex-style synchronized repaint. No literal line feed or space
// separates the marker, worker code, summary and following composer row.
function repaint(code: string, prefix = "•") {
	return [
		"\x1b[?2026h\x1b[?25l\x1b[8;1HAcknowledged.",
		`\x1b[9;1H\x1b[2K\x1b[1m${prefix}\x1b[0m\x1b[9;3H`,
		`LAZIFY-\x1b[38;5;42mSWARM-DONE\x1b[0m\x1b[21G${code}\x1b[1CNo\x1b[1Cchanges.`,
		"\x1b[K\x1b[11;1H› Ask anything\x1b[11;3H\x1b[?25h\x1b[?2026l",
	].join("");
}

describe("Codex terminal redraws", () => {
	it("matches the visible xterm row for every two-chunk split, including OSC hyperlinks", async () => {
		const raw = repaint(CODE_A).replace("No", "\x1b]8;;https://example.invalid\x1b\\No\x1b]8;;\x1b\\");
		const term = new Terminal({ cols: 80, rows: 24, allowProposedApi: true });
		try {
			await new Promise<void>((resolve) => term.write(raw, resolve));
			expect(term.buffer.active.getLine(8)?.translateToString(true)).toBe(
				`• ${COMPLETION_MARKER} ${CODE_A} No changes.`,
			);
		} finally {
			term.dispose();
		}
		for (let i = 0; i <= raw.length; i++) {
			trackSwarm(SPACE, [worker("A", "run-a", CODE_A)]);
			output("run-a", raw.slice(0, i));
			output("run-a", raw.slice(i));
			expect(swarmReport(SPACE.workspaceId)?.workers[0], `split at ${i}`).toMatchObject({
				completion: "reported",
				completionSummary: "No changes.",
			});
		}
	});

	it("does not turn a quoted line into a report when its prefix scrolls out of the read buffer", () => {
		const example = line(CODE_A);
		output("run-a", "> " + example + "x".repeat(200_000 - example.length));
		expect(completion("run-a")).toBe("pending");
	});

	it("ignores an OSC title containing a marker even across a split string terminator", () => {
		output("run-a", `\x1b]0;title\n${line(CODE_A)}\x1b`);
		output("run-a", "\\\x1b[4;1Hordinary text\x1b[5;1H");
		expect(completion("run-a")).toBe("pending");
	});

	it("settles two live workers via swarm_status even with interleaved single-character chunks", async () => {
		forgetRuns();
		watchRuns();
		trackSwarm(SPACE, [worker("A", "run-a", CODE_A), worker("B", "run-b", CODE_B)]);
		const a = repaint(CODE_A);
		const b = repaint(CODE_B);
		for (let i = 0; i < a.length; i++) {
			output("run-a", a[i]);
			output("run-b", b[i]);
		}
		const handle = swarmMcpHandler("fake", {} as SwarmHost, () => undefined);
		const response = await handle({
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: "Bearer fake" },
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "tools/call",
				params: { name: "swarm_status", arguments: { workspaceId: SPACE.workspaceId } },
			}),
		});
		const status = JSON.parse(JSON.parse(response.body).result.content[0].text);
		const expected = { state: "running", completion: "reported", completionSummary: "No changes." };
		expect(status).toMatchObject({ settled: true, workers: [expected, expected] });
	});

	it("recognizes a row transition, not styling, clearing, horizontal motion or the end of a frame", () => {
		output("run-a", `\x1b[3;1H• ${COMPLETION_MARKER} ${CODE_A} ok\x1b[0m\x1b[K\x1b[3;45H\x1b[?2026l`);
		expect(completion("run-a")).toBe("pending");
		output("run-a", "\x1b[1");
		expect(completion("run-a")).toBe("pending");
		output("run-a", "B");
		expect(completion("run-a")).toBe("reported");
	});

	it("rejects positioned quotes, prompt echoes, examples, partial codes and another worker's repaint", () => {
		for (const prefix of [">", "›", "-", "Example:", "`"]) output("run-a", repaint(CODE_A, prefix));
		output("run-a", repaint(CODE_B));
		output("run-a", repaint(CODE_A.slice(0, -1)));
		output("run-a", repaint(CODE_A + "f"));
		const echo = workerInstruction("Op", "Goal", { name: "A", scope: "src" }, CODE_A);
		output("run-a", "\x1b[1;1H› " + echo.replaceAll(" ", "\x1b[C") + "\x1b[2;1H");
		expect(completion("run-a")).toBe("pending");
	});
});

it("invalidates a replaced lead and clears the previous worker's completion and output", async () => {
	const { announceReplacement } = await import("@/shared/terminal/session-restart");
	const { reserveLeader, leaderFor } = await import("@/features/agents/lib/swarm/swarm-leaders");
	reserveLeader("fixture", "codex").bind("lead", "/demo");
	output("run-a", line(CODE_A));
	expect(completion("run-a")).toBe("reported");
	announceReplacement("run-a", "fresh");
	expect(completion("run-a")).toBeUndefined();
	expect(swarmReport("swarm-1")?.workers[0]).toMatchObject({
		runId: "fresh",
		state: "running",
		completion: "not_requested",
		currentStep: null,
	});
	output("fresh", line(CODE_A));
	expect(completion("fresh")).toBe("not_requested");
	announceReplacement("lead", "replacement");
	expect(leaderFor("lead")).toBeUndefined();
	expect(leaderFor("replacement")).toBeUndefined();
});
