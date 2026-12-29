// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	answerApproval,
	pendingApprovals,
	setProjectAllowed,
	subscribeApprovals,
} from "@/features/agents/lib/swarm/swarm-approval";
import { swarmMcpHandler, type SwarmCall } from "@/features/agents/lib/swarm/swarm-mcp";
import { forgetRuns, watchRuns, READ_PAGE_CHARACTERS } from "@/features/agents/lib/swarm/swarm-runs";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

const TOKEN = "tok-123";
const project = { projectName: "Demo", projectPath: "/w/demo" };
const other = { projectName: "Other", projectPath: "/w/other" };

type Listener = (event: never) => void;
const listeners: Record<string, Set<Listener>> = {};
const on = (name: string) => (callback: Listener) => {
	(listeners[name] ??= new Set()).add(callback);
	return () => listeners[name].delete(callback);
};
const emit = (name: string, event: object) => {
	for (const callback of listeners[name] ?? []) callback(event as never);
};

let runCount = 0;
let calls: SwarmCall[];
let host: SwarmHost;
let handle: ReturnType<typeof swarmMcpHandler>;
const written: [string, string][] = [];
const started: { sourceId: string; accountId?: string }[] = [];
const stopped: string[] = [];

function makeHost(): SwarmHost {
	return {
		projects: () => [project as never, other as never],
		agents: async () => [
			{ id: "claude", label: "Claude", available: true },
			{ id: "codex", label: "Codex", available: false },
		],
		accounts: async () => [
			{ id: "ccpg", label: "CCPG" },
			{ id: "infinity", label: "Infinity" },
		],
		launcher: {
			createWorkspace: (input) => ({ ...input, id: `swarm-${++runCount}`, createdAt: "now" }),
			start: async (input) => {
				started.push({ sourceId: input.sourceId, accountId: input.accountId });
				return `run-${input.title}-${runCount}`;
			},
		},
		write: async (runId, text, valid) => {
			if (!valid()) return false;
			written.push([runId, text]);
			return true;
		},
		stop: async (runId) => {
			stopped.push(runId);
		},
		release: async (runId) => {
			stopped.push(runId);
		},
	};
}

let nextId = 1;
async function rpc(
	method: string,
	params?: object,
	headers: Record<string, string> = { Authorization: `Bearer ${TOKEN}` },
) {
	const response = await handle({
		method: "POST",
		path: "/swarm-mcp",
		headers,
		body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
	});
	return { status: response.status, body: JSON.parse(response.body || "null") };
}

async function tool(name: string, args: object = {}) {
	const { body } = await rpc("tools/call", { name, arguments: args });
	const text: string = body.result.content[0].text;
	return { isError: body.result.isError as boolean, text, data: body.result.isError ? null : JSON.parse(text) };
}

/** Approves the next question the user would see, as soon as it appears. */
function userAnswers(answer: "approved" | "declined") {
	const stop = subscribeApprovals(() => {
		const next = pendingApprovals()[0];
		if (next) {
			stop();
			answerApproval(next.id, answer);
		}
	});
}

const twoWorkers = (extra: object = {}) => ({
	project: "Demo",
	operation: "Split API",
	objective: "List files in your scope",
	agentId: "claude",
	workers: [
		{ name: "Implementation", scope: "src", kind: "other" },
		{ name: "Verification", scope: "tests", kind: "other" },
	],
	...extra,
});

beforeEach(() => {
	localStorage.clear();
	for (const name of ["onPtyData", "onScriptStatus", "onSessionKilled", "onAgentAttention"]) listeners[name]?.clear();
	globalThis.lazify = {
		onPtyData: on("onPtyData"),
		onScriptStatus: on("onScriptStatus"),
		onSessionKilled: on("onSessionKilled"),
		onAgentAttention: on("onAgentAttention"),
	} as never;
	calls = [];
	written.length = 0;
	started.length = 0;
	stopped.length = 0;
	host = makeHost();
	handle = swarmMcpHandler(TOKEN, host, (call) => calls.push(call));
	watchRuns();
});

afterEach(() => {
	forgetRuns();
	vi.useRealTimers();
});

describe("swarm MCP transport", () => {
	it("rejects a wrong or missing token with 401, and accepts bearer or query token", async () => {
		expect((await rpc("tools/list", {}, { Authorization: "Bearer nope" })).status).toBe(401);
		expect((await rpc("tools/list", {}, {})).status).toBe(401);
		expect((await rpc("tools/list")).status).toBe(200);
		const viaQuery = await handle({
			method: "POST",
			path: `/swarm-mcp?token=${TOKEN}`,
			headers: {},
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
		});
		expect(viaQuery.status).toBe(200);
	});

	it("answers bad JSON, unknown methods and notifications plainly", async () => {
		const bad = await handle({
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: `Bearer ${TOKEN}` },
			body: "{nope",
		});
		expect(JSON.parse(bad.body).error.message).toMatch(/isn't valid JSON/);
		expect((await rpc("nothing/here")).body.error.message).toMatch(/Unknown method/);
		const note = await handle({
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: `Bearer ${TOKEN}` },
			body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
		});
		expect(note.status).toBe(202);
		expect(
			(await handle({ method: "GET", path: "/swarm-mcp", headers: { Authorization: `Bearer ${TOKEN}` }, body: "" }))
				.status,
		).toBe(405);
	});

	it("lists its tools and carries the lead-agent guide", async () => {
		const names = (await rpc("tools/list")).body.result.tools.map((entry: { name: string }) => entry.name);
		expect(names).toEqual([
			"swarm_projects",
			"swarm_agents",
			"swarm_accounts",
			"swarm_start",
			"swarm_list",
			"swarm_status",
			"swarm_wait",
			"swarm_read",
			"swarm_message",
			"swarm_release",
			"swarm_stop",
		]);
		expect((await rpc("initialize")).body.result.instructions).toMatch(/disjoint scopes/);
		const prompt = (await rpc("prompts/get", { name: "swarm_lead_guide" })).body.result;
		expect(prompt.messages[0].content.text).toMatch(/verification worker/);
	});
});

describe("a lead agent allocating its own subagents", () => {
	it("lists, starts after approval, follows, reads, messages and stops", async () => {
		expect((await tool("swarm_projects")).data.map((entry: { projectName: string }) => entry.projectName)).toEqual([
			"Demo",
			"Other",
		]);
		expect((await tool("swarm_agents")).data).toEqual([{ id: "claude", label: "Claude" }]);

		userAnswers("approved");
		const start = await tool("swarm_start", twoWorkers());
		expect(start.isError).toBe(false);
		const { workspaceId, workers } = start.data;
		expect(workers.map((worker: { name: string }) => worker.name)).toEqual(["Implementation", "Verification"]);
		const [first, second] = workers.map((worker: { runId: string }) => worker.runId);

		expect(
			(await tool("swarm_status", { workspaceId })).data.workers.map((worker: { state: string }) => worker.state),
		).toEqual(["running", "running"]);

		emit("onPtyData", { runId: first, data: "\u001B[32mListing src\u001B[0m\r\nApp.tsx\r\n" });
		emit("onAgentAttention", { runId: second, waiting: true });
		let status = (await tool("swarm_status", { workspaceId })).data.workers;
		expect(status[0]).toMatchObject({ state: "running", currentStep: "App.tsx" });
		expect(status[1].state).toBe("waiting");

		emit("onScriptStatus", { runId: first, status: "done", exitCode: 0 });
		emit("onScriptStatus", { runId: second, status: "error", exitCode: 1 });
		status = (await tool("swarm_status", { workspaceId })).data.workers;
		expect(status.map((worker: { state: string }) => worker.state)).toEqual(["finished", "failed"]);

		const read = await tool("swarm_read", { workspaceId, runId: first });
		expect(read.data.text).toBe("Listing src\nApp.tsx\n");
		expect(read.data).toMatchObject({ more: false, cursor: 20 });

		expect((await tool("swarm_message", { workspaceId, runId: first, message: "go on" })).text).toMatch(/finished/);

		expect(calls.map((call) => [call.tool, call.outcome])).toContainEqual(["swarm_start", "done"]);
		expect(JSON.stringify(calls)).not.toContain(TOKEN);
	});

	it("runs the workers under the named account and says so in the approval", async () => {
		let asked: unknown;
		const stop = subscribeApprovals(() => {
			const next = pendingApprovals()[0];
			if (!next) return;
			stop();
			asked = next.request;
			answerApproval(next.id, "approved");
		});
		const start = await tool("swarm_start", twoWorkers({ account: "infinity" }));
		expect(start.isError).toBe(false);
		expect(started).toEqual([
			{ sourceId: "claude", accountId: "infinity" },
			{ sourceId: "claude", accountId: "infinity" },
		]);
		expect(asked).toMatchObject({ kind: "start", agentLabel: "Claude", accountLabel: "Infinity" });
	});

	it("matches an account by its name too, ignoring case", async () => {
		userAnswers("approved");
		await tool("swarm_start", twoWorkers({ account: "ccpg" }));
		userAnswers("approved");
		await tool("swarm_start", twoWorkers({ account: "CcPg", operation: "Again" }));
		expect(started.map((entry) => entry.accountId)).toEqual(["ccpg", "ccpg", "ccpg", "ccpg"]);
	});

	it("starts nothing and lists the choices when the account is unknown", async () => {
		const start = await tool("swarm_start", twoWorkers({ account: "work" }));
		expect(start.isError).toBe(true);
		expect(start.text).toMatch(/"work" isn't an account Lazify knows. Available: CCPG, Infinity/);
		expect(started).toEqual([]);
		expect(pendingApprovals()).toEqual([]);
	});

	it("leaves the account to the picker when none is named", async () => {
		userAnswers("approved");
		await tool("swarm_start", twoWorkers());
		expect(started.every((entry) => entry.accountId === undefined)).toBe(true);
	});

	it("messages a live worker after approval and writes it to that session", async () => {
		userAnswers("approved");
		const { workspaceId, workers } = (await tool("swarm_start", twoWorkers())).data;
		userAnswers("approved");
		const sent = await tool("swarm_message", { workspaceId, runId: workers[0].runId, message: "use src/b.ts" });
		expect(sent.data.delivered).toBe(true);
		expect(written).toEqual([[workers[0].runId, "use src/b.ts\n"]]);
	});

	it("stops one worker or the whole workspace and never touches anything else", async () => {
		userAnswers("approved");
		const { workspaceId, workers } = (await tool("swarm_start", twoWorkers())).data;
		const one = await tool("swarm_stop", { workspaceId, runId: workers[0].runId });
		expect(one.data.stopped).toEqual([workers[0].runId]);
		const all = await tool("swarm_stop", { workspaceId });
		expect(all.data.stopped).toEqual([workers[1].runId]);
		expect(stopped).toEqual([workers[0].runId, workers[1].runId]);
		const states = (await tool("swarm_status", { workspaceId })).data.workers.map(
			(worker: { state: string }) => worker.state,
		);
		expect(states).toEqual(["stopped", "stopped"]);
	});

	it("pages long output with a cursor and caps each page", async () => {
		userAnswers("approved");
		const { workspaceId, workers } = (await tool("swarm_start", twoWorkers())).data;
		const runId = workers[0].runId;
		emit("onPtyData", { runId, data: "x".repeat(READ_PAGE_CHARACTERS * 2 + 10) });
		const first = (await tool("swarm_read", { workspaceId, runId, since: 0 })).data;
		expect(first.text).toHaveLength(READ_PAGE_CHARACTERS);
		expect(first.more).toBe(true);
		const last = (await tool("swarm_read", { workspaceId, runId, since: first.cursor + READ_PAGE_CHARACTERS })).data;
		expect(last).toMatchObject({ more: false });
		const latest = (await tool("swarm_read", { workspaceId, runId })).data;
		expect(latest.text).toHaveLength(READ_PAGE_CHARACTERS);
	});
});

describe("account sign-in and work-type routing", () => {
	const signIns = () => [
		{ id: "default", label: "Default", signIn: { claude: "signed_in", codex: "signed_out" } as const },
		{ id: "ccpg", label: "CCPG", active: true, signIn: { claude: "signed_out", codex: "signed_in" } as const },
		{ id: "infinity", label: "Infinity", signIn: { claude: "unknown", codex: "signed_in" } as const },
	];

	beforeEach(() => {
		host.agents = async () => [
			{ id: "claude", label: "Claude", available: true },
			{ id: "codex", label: "Codex", available: true },
		];
		host.accounts = async () => signIns();
	});

	const mixed = (first: object = {}, second: object = {}) =>
		twoWorkers({
			workers: [
				{ name: "Api", scope: "src", kind: "logic", account: "default", ...first },
				{ name: "Motion", scope: "ui", kind: "ui", agentId: "codex", ...second },
			],
		});

	const requests = () => {
		const seen: unknown[] = [];
		const stop = subscribeApprovals(() => {
			const next = pendingApprovals()[0];
			if (!next) return;
			seen.push(next.request);
			answerApproval(next.id, "approved");
		});
		return { seen, stop };
	};

	it("lists each login's sign-in state and nothing else about it", async () => {
		host.accounts = async () =>
			signIns().map((account) => ({ ...account, email: "fake@example.invalid", token: "fake-token-value" }));
		const { data, text } = await tool("swarm_accounts");
		expect(data).toEqual([
			{ id: "default", label: "Default", active: false, signIn: { claude: "signed_in", codex: "signed_out" } },
			{ id: "ccpg", label: "CCPG", active: true, signIn: { claude: "signed_out", codex: "signed_in" } },
			{ id: "infinity", label: "Infinity", active: false, signIn: { claude: "unknown", codex: "signed_in" } },
		]);
		expect(text).not.toMatch(/fake|email|token|@/);
	});

	it("starts Claude and Codex workers, each under its own agent and account", async () => {
		const { seen, stop } = requests();
		const start = await tool("swarm_start", mixed());
		stop();
		expect(start.isError).toBe(false);
		expect(started).toEqual([
			{ sourceId: "claude", accountId: "default" },
			{ sourceId: "codex", accountId: "ccpg" },
		]);
		expect(seen).toMatchObject([
			{
				agentLabel: "Claude, Codex",
				accountLabel: "Default, CCPG",
				workers: [
					{ name: "Api", agentLabel: "Claude", accountLabel: "Default" },
					{ name: "Motion", agentLabel: "Codex", accountLabel: "CCPG" },
				],
			},
		]);
	});

	it("lets a worker's account override the swarm's", async () => {
		const { stop } = requests();
		await tool("swarm_start", { ...mixed({ account: undefined }, { account: "ccpg" }), account: "infinity" });
		stop();
		expect(started.map((entry) => entry.accountId)).toEqual(["infinity", "ccpg"]);
	});

	it.each([
		["a named account signed out for a worker's agent", mixed({}, { account: "default" }), /Default.*codex.*CCPG/],
		["the active account signed out, when none is named", mixed({ account: undefined }), /CCPG.*claude.*Default/],
		["a signed-out account for the whole swarm", twoWorkers({ account: "ccpg" }), /CCPG.*claude.*Default/],
	])("refuses %s before asking the user", async (_label, args, message) => {
		const createWorkspace = vi.spyOn(host.launcher, "createWorkspace");
		const { seen, stop } = requests();
		const result = await tool("swarm_start", args);
		stop();
		expect(result.isError).toBe(true);
		expect(result.text).toMatch(message);
		expect(seen).toEqual([]);
		expect(createWorkspace).not.toHaveBeenCalled();
		expect(started).toEqual([]);
	});

	it.each([
		["logic work on codex", { kind: "logic", agentId: "codex" }, /"claude"/],
		["ui work on claude", { kind: "ui", agentId: "claude" }, /"codex"/],
		["ui work left on the swarm's claude", { kind: "ui" }, /"codex"/],
		["an unknown kind", { kind: "design" }, /logic, ui, other/],
	])("refuses %s and changes nothing", async (_label, worker, message) => {
		const { seen, stop } = requests();
		const result = await tool("swarm_start", twoWorkers({ workers: [{ name: "A", scope: "src", ...worker }] }));
		stop();
		expect(result.isError).toBe(true);
		expect(result.text).toMatch(message);
		expect(seen).toEqual([]);
		expect(started).toEqual([]);
	});

	it.each(["claude", "codex"])("lets other work go to %s, under the active account", async (agentId) => {
		host.accounts = async () => [
			{ id: "both", label: "Both", active: true, signIn: { claude: "signed_in", codex: "signed_in" } },
		];
		const { stop } = requests();
		const result = await tool("swarm_start", twoWorkers({ agentId }));
		stop();
		expect(result.isError).toBe(false);
		expect(started).toEqual([
			{ sourceId: agentId, accountId: "both" },
			{ sourceId: agentId, accountId: "both" },
		]);
	});

	it.each(["unavailable", "signed out everywhere"])("falls back when the routed agent is %s", async (reason) => {
		if (reason === "unavailable")
			host.agents = async () => [
				{ id: "claude", label: "Claude", available: true },
				{ id: "codex", label: "Codex", available: false },
			];
		else
			host.accounts = async () => [
				{ id: "default", label: "Default", active: true, signIn: { claude: "signed_in", codex: "signed_out" } },
			];
		const { stop } = requests();
		const result = await tool("swarm_start", {
			...twoWorkers({ workers: [{ name: "A", scope: "src", kind: "ui" }] }),
			account: "default",
		});
		stop();
		expect(result.isError).toBe(false);
		expect(started.map((entry) => entry.sourceId)).toEqual(["claude"]);
	});

	it("refuses a worker with no kind before asking, naming it and the choices", async () => {
		const createWorkspace = vi.spyOn(host.launcher, "createWorkspace");
		const { seen, stop } = requests();
		const result = await tool(
			"swarm_start",
			twoWorkers({
				agentId: "codex",
				workers: [
					{ name: "Labelled", scope: "src", kind: "other" },
					{ name: "Unlabelled", scope: "tests" },
				],
			}),
		);
		stop();
		expect(result.isError).toBe(true);
		expect(result.text).toMatch(/"Unlabelled".*"kind".*logic, ui, other/);
		expect(seen).toEqual([]);
		expect(createWorkspace).not.toHaveBeenCalled();
		expect(started).toEqual([]);
		expect(calls.at(-1)?.outcome).toBe("refused");
	});

	it("sends logic work to codex when claude is unavailable", async () => {
		host.agents = async () => [
			{ id: "claude", label: "Claude", available: false },
			{ id: "codex", label: "Codex", available: true },
		];
		const { stop } = requests();
		const result = await tool("swarm_start", {
			...twoWorkers({ agentId: "codex" }),
			workers: [{ name: "A", scope: "src", kind: "logic" }],
		});
		stop();
		expect(result.isError).toBe(false);
		expect(started.map((entry) => entry.sourceId)).toEqual(["codex"]);
	});

	it("doesn't fall back while the routed agent might be signed in somewhere", async () => {
		host.accounts = async () => [
			{ id: "default", label: "Default", active: true, signIn: { claude: "signed_in", codex: "signed_out" } },
			{ id: "maybe", label: "Maybe", signIn: { claude: "signed_in", codex: "unknown" } },
		];
		const result = await tool("swarm_start", twoWorkers({ workers: [{ name: "A", scope: "src", kind: "ui" }] }));
		expect(result.text).toMatch(/"codex"/);
		expect(started).toEqual([]);
	});

	it("refuses a worker whose own agent isn't available", async () => {
		const result = await tool("swarm_start", mixed({}, { agentId: "nope", kind: "other" }));
		expect(result.text).toMatch(/"nope" isn't available/);
		expect(started).toEqual([]);
	});
});

describe("safety rules", () => {
	it("starts nothing when the user declines, and says so", async () => {
		const createWorkspace = vi.spyOn(host.launcher, "createWorkspace");
		userAnswers("declined");
		const result = await tool("swarm_start", twoWorkers());
		expect(result.isError).toBe(true);
		expect(result.text).toMatch(/declined.*Nothing was started/);
		expect(createWorkspace).not.toHaveBeenCalled();
		expect(calls.at(-1)).toMatchObject({ tool: "swarm_start", outcome: "refused" });
	});

	it("starts nothing when the user never answers", async () => {
		vi.useFakeTimers();
		const createWorkspace = vi.spyOn(host.launcher, "createWorkspace");
		const pending = tool("swarm_start", twoWorkers());
		await vi.advanceTimersByTimeAsync(120_001);
		const result = await pending;
		expect(result.text).toMatch(/didn't answer in time.*Nothing was started/);
		expect(createWorkspace).not.toHaveBeenCalled();
		expect(pendingApprovals()).toHaveLength(0);
	});

	it("shows the user project, operation, objective, agent and every scope", async () => {
		let seen: unknown;
		const stop = subscribeApprovals(() => {
			const next = pendingApprovals()[0];
			if (!next) return;
			seen = next.request;
			stop();
			answerApproval(next.id, "declined");
		});
		await tool("swarm_start", twoWorkers());
		expect(seen).toMatchObject({
			kind: "start",
			projectName: "Demo",
			operation: "Split API",
			objective: "List files in your scope",
			agentLabel: "Claude",
			workers: [
				{ name: "Implementation", scope: "src", kind: "other" },
				{ name: "Verification", scope: "tests", kind: "other" },
			],
		});
	});

	it("skips the question only for a project the user allowed", async () => {
		setProjectAllowed("/w/demo", true);
		expect((await tool("swarm_start", twoWorkers())).isError).toBe(false);
		expect(pendingApprovals()).toHaveLength(0);
		vi.useFakeTimers();
		const asked = tool("swarm_start", twoWorkers({ project: "Other" }));
		await vi.advanceTimersByTimeAsync(0);
		expect(pendingApprovals()).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(120_001);
		expect((await asked).isError).toBe(true);
	});

	it.each([
		[
			"overlapping scopes",
			{
				workers: [
					{ name: "A", scope: "src", kind: "other" },
					{ name: "B", scope: "src/api", kind: "other" },
				],
			},
			/overlap/,
		],
		["an unknown project", { project: "/etc" }, /isn't a project Lazify has synced/],
		["no workers", { workers: [] }, /at least one worker/],
		[
			"too many workers",
			{ workers: Array.from({ length: 7 }, (_, index) => ({ name: `W${index}`, scope: `d${index}`, kind: "other" })) },
			/at most 6/,
		],
		["an unavailable agent", { agentId: "codex" }, /isn't available/],
		["a scope outside the project", { workers: [{ name: "A", scope: "../x", kind: "other" }] }, /inside the project/],
	])("refuses %s and changes nothing", async (_label, override, message) => {
		const createWorkspace = vi.spyOn(host.launcher, "createWorkspace");
		const result = await tool("swarm_start", twoWorkers(override));
		expect(result.isError).toBe(true);
		expect(result.text).toMatch(message);
		expect(createWorkspace).not.toHaveBeenCalled();
		expect(pendingApprovals()).toHaveLength(0);
		expect(calls.at(-1)?.outcome).toBe("refused");
	});

	it("allows at most two live swarms, and frees a slot when one stops", async () => {
		userAnswers("approved");
		const one = (await tool("swarm_start", twoWorkers())).data;
		userAnswers("approved");
		await tool("swarm_start", twoWorkers({ operation: "Second" }));
		const third = await tool("swarm_start", twoWorkers({ operation: "Third" }));
		expect(third.isError).toBe(true);
		expect(third.text).toMatch(/2 swarms are already running/);
		await tool("swarm_stop", { workspaceId: one.workspaceId });
		userAnswers("approved");
		expect((await tool("swarm_start", twoWorkers({ operation: "Third" }))).isError).toBe(false);
	});

	it("only reaches swarms it started", async () => {
		const status = await tool("swarm_status", { workspaceId: "swarm-from-the-launcher" });
		expect(status.isError).toBe(true);
		expect(status.text).toMatch(/No swarm started through this server/);
		userAnswers("approved");
		const { workspaceId } = (await tool("swarm_start", twoWorkers())).data;
		expect((await tool("swarm_read", { workspaceId, runId: "someone-elses-run" })).text).toMatch(
			/isn't a worker of this swarm/,
		);
	});

	it("turns unexpected failures into a plain message without a stack trace", async () => {
		host.agents = async () => {
			throw new Error("boom at /Users/x/secret.ts:12");
		};
		const result = await tool("swarm_agents");
		expect(result.isError).toBe(true);
		expect(result.text).not.toMatch(/boom|secret|\.ts/);
		expect(calls.at(-1)?.outcome).toBe("failed");
	});
});

describe("verified leader ownership", () => {
	const asLeader = (key: string, name: string, args: object) =>
		rpc("tools/call", { name, arguments: args }, { Authorization: `Bearer ${key}` });

	it("isolates two leaders, refuses pending and forged identities and shows the actual assignment", async () => {
		const { reserveLeader, revokeLeader } = await import("@/features/agents/lib/swarm/swarm-leaders");
		const first = reserveLeader("fixture-one", "codex");
		expect((await asLeader("fixture-one", "swarm_start", twoWorkers())).status).toBe(403);
		first.bind("one", "/w/demo");
		reserveLeader("fixture-two", "codex").bind("two", "/w/demo");
		const start = vi.spyOn(host.launcher, "start");
		const plan = twoWorkers({ workers: [{ name: "Build", scope: "src", task: "List modules", kind: "other" }] });
		const pending = asLeader("fixture-one", "swarm_start", plan);
		await vi.waitFor(() => expect(pendingApprovals()).toHaveLength(1));
		expect(pendingApprovals()[0].request).toMatchObject({ workers: plan.workers });
		expect(start).not.toHaveBeenCalled();
		answerApproval(pendingApprovals()[0].id, "approved");
		const response = await pending;
		const { workspaceId, workers } = JSON.parse(response.body.result.content[0].text);
		expect(start.mock.calls[0][0].instruction).toContain("Your assignment: List modules");
		const args = { workspaceId, leaderId: "one", runId: workers[0].runId, message: "wrong caller" };
		for (const name of ["swarm_message", "swarm_status", "swarm_read", "swarm_stop"]) {
			expect((await tool(name, args)).isError).toBe(true);
			expect((await asLeader("fixture-two", name, args)).body.result.isError).toBe(true);
		}
		expect((await asLeader("fixture-one", "swarm_status", args)).body.result.isError).toBe(false);
		expect(stopped).toEqual([]);
		expect(written).toEqual([]);
		const message = asLeader("fixture-one", "swarm_message", args);
		await vi.waitFor(() => expect(pendingApprovals()).toHaveLength(1));
		revokeLeader("one");
		answerApproval(pendingApprovals()[0].id, "approved");
		expect((await message).body.result.isError).toBe(true);
		expect(written).toEqual([]);
		expect((await asLeader("fixture-one", "swarm_status", args)).status).toBe(401);
	});

	it("refuses an approved launch after its verified caller exits", async () => {
		const { reserveLeader } = await import("@/features/agents/lib/swarm/swarm-leaders");
		reserveLeader("fixture-exit", "codex").bind("lead", "/w/demo");
		const start = vi.spyOn(host.launcher, "start");
		const pending = asLeader("fixture-exit", "swarm_start", twoWorkers());
		await vi.waitFor(() => expect(pendingApprovals()).toHaveLength(1));
		emit("onSessionKilled", { runId: "lead" });
		answerApproval(pendingApprovals()[0].id, "approved");
		expect((await pending).body.result.isError).toBe(true);
		expect(start).not.toHaveBeenCalled();
	});
});

it("accepts a consolidated result only from the verified owner after settlement", async () => {
	const { reserveLeader } = await import("@/features/agents/lib/swarm/swarm-leaders");
	const { trackedSwarm } = await import("@/features/agents/lib/swarm/swarm-runs");
	reserveLeader("result-fixture", "codex").bind("reporter", "/w/demo");
	const headers = { Authorization: "Bearer result-fixture" };
	const local = async (name: string, args: object) =>
		(await rpc("tools/call", { name, arguments: args }, headers)).body.result;
	expect((await rpc("tools/list", {}, headers)).body.result.tools).toContainEqual(
		expect.objectContaining({ name: "swarm_summary" }),
	);
	userAnswers("approved");
	const { workspaceId, workers } = JSON.parse((await local("swarm_start", twoWorkers())).content[0].text);
	const args = { workspaceId, summary: "Both workers finished. No changes." };
	expect((await local("swarm_summary", args)).isError).toBe(true);
	for (const worker of workers) emit("onScriptStatus", { runId: worker.runId, status: "done", exitCode: 0 });
	expect((await tool("swarm_summary", args)).isError).toBe(true);
	expect(trackedSwarm(workspaceId)?.summary).toBeUndefined();
	expect((await local("swarm_summary", args)).isError).toBe(false);
	expect(trackedSwarm(workspaceId)?.summary).toBe(args.summary);
	expect(JSON.stringify(localStorage)).not.toContain(args.summary);
});

it("rejects duplicate authorization and ambiguous terminal identities without restoring them", async () => {
	const { reserveLeader, callerFor, reconcileLeaders } = await import("@/features/agents/lib/swarm/swarm-leaders");
	const first = reserveLeader("a", "codex");
	first.bind("one", "/w/demo");
	expect((await rpc("tools/list", {}, { Authorization: "Bearer a", authorization: "Bearer tok-123" })).status).toBe(
		401,
	);
	expect(reserveLeader("b", "codex").bind("one", "/w/demo")).toBeUndefined();
	expect(callerFor("a")).toBeUndefined();
	expect(callerFor("b")).toBeUndefined();
	reserveLeader("c", "codex").bind("two", "/w/demo");
	const panel = {
		runId: "two",
		projectPath: "/w/demo",
		kind: "agent",
		sourceId: "codex",
		exited: false,
		swarmRole: "leader",
	};
	reconcileLeaders([panel, panel]);
	reconcileLeaders([panel]);
	expect(callerFor("c")).toBeUndefined();
});
