import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentAttentionEvent, AgentRunEvent, AutopilotAnsweredEvent } from "@/platform/agents";

import { createFakeTerminal } from "./fake-terminal";

const WORKING_FRAME = [
	"· Thinking… (12s · ↑ 1.2k tokens · esc to interrupt)",
	"",
	"╭──────────────────────────────────────╮",
	"│ >                                    │",
	"╰──────────────────────────────────────╯",
	"  ? for shortcuts",
].join("\n");

const IDLE_FRAME = [
	"✳ Cooked for 48s",
	"",
	"╭──────────────────────────────────────╮",
	"│ >                                    │",
	"╰──────────────────────────────────────╯",
	"  ? for shortcuts",
].join("\n");

const QUESTION = "Do you want to proceed?\n1. Yes\n2. No";

let fake = createFakeTerminal();
let files: Record<string, string> = {};
let focused = true;
let notifications: Array<{ id: string; title: string; body?: string }> = [];
let bounces = 0;
const clickHandlers = new Set<(id: string) => void>();
const onPath = new Set(["claude"]);
let codexHelp = "";

vi.mock("@chain/sdk", () => ({
	desktop: {
		get terminal() {
			return fake.api;
		},
		attention: {
			isFocused: async () => focused,
			notify: async (options: { id: string; title: string; body?: string }) => {
				notifications.push(options);
				return { outcome: "shown" };
			},
			requestAttention: async () => {
				bounces += 1;
			},
			onNotificationClick: (handler: (id: string) => void) => {
				clickHandlers.add(handler);
				return () => clickHandlers.delete(handler);
			},
		},
	},
}));

vi.mock("@/platform/exec", () => ({
	currentOs: async () => "macos",
	environmentVariable: async (name: string) => ({ SHELL: "/bin/zsh", HOME: "/Users/dev" })[name] ?? null,
	pathExistsOnDisk: async () => false,
	execFile: async (command: string, args: string[]) => {
		if (command === "which" && onPath.has(args[0])) return { stdout: `/usr/local/bin/${args[0]}\n`, stderr: "" };
		if (command === "lsof" || command === "ps") return { stdout: "", stderr: "" };
		if (command === "/usr/local/bin/codex" && args[0] === "--help") return { stdout: codexHelp, stderr: "" };
		throw new Error(`${command} ${args.join(" ")} failed`);
	},
}));

vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/app",
	readTextFile: async (path: string) => files[path] ?? null,
	pathExists: async (path: string) => path in files,
	listFolder: async () => [],
	writeTextFile: async (path: string, text: string) => {
		files[path] = text;
	},
	projectReader: () => ({ exists: async () => false, list: async () => [], readText: async () => null }),
}));

const load = async () => ({ agents: await import("@/platform/agents"), scripts: await import("@/platform/scripts") });

beforeEach(() => {
	fake = createFakeTerminal();
	files = {};
	focused = true;
	notifications = [];
	bounces = 0;
	clickHandlers.clear();
	vi.resetModules();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("platform agents", () => {
	it("lists built-in agents by whether their CLI is installed, then custom ones", async () => {
		const { agents } = await load();
		await agents.addCustomAgent({ label: "  Aider Pro ", command: " aider --yes " });

		const listed = await agents.listAgents();

		expect(listed.map(({ id, available }) => [id, available])).toEqual([
			["claude", true],
			["codex", false],
			["gemini", false],
			["copilot", false],
			["cursor", false],
			["custom-aider-pro", true],
		]);
		expect(JSON.parse(files["/app/custom-agents.json"])).toEqual([
			{ id: "custom-aider-pro", label: "Aider Pro", command: "aider --yes" },
		]);
	});

	it("gives clashing custom agents distinct ids and removes them", async () => {
		const { agents } = await load();
		const first = await agents.addCustomAgent({ label: "Aider", command: "aider" });
		const second = await agents.addCustomAgent({ label: "aider!", command: "aider --model x" });

		expect([first.id, second.id]).toEqual(["custom-aider", "custom-aider-2"]);

		await agents.removeCustomAgent(first.id);
		expect((await agents.listAgents()).filter((agent) => agent.custom).map((agent) => agent.id)).toEqual([
			"custom-aider-2",
		]);
	});

	it("launches an agent from where its CLI lives, resuming when asked", async () => {
		const { agents } = await load();

		await expect(agents.openAgentTerminal("claude", "/work/web")).resolves.toEqual({ runId: "pty-t1" });
		await agents.openAgentTerminal("claude", "/work/web", 100, 40, "abc-123");
		await agents.openAgentTerminal("codex", "/work/web", undefined, undefined, "s-9");

		expect(fake.sessions.get("t1")).toMatchObject({
			command: "/usr/local/bin/claude",
			args: ["--session-id", expect.stringMatching(/^[0-9a-f-]{36}$/)],
			cwd: "/work/web",
			cols: 120,
			rows: 30,
			label: "Claude",
			metadata: { kind: "agent", agentId: "claude", hidden: "false", sessionId: expect.any(String) },
		});
		expect(fake.sessions.get("t1")?.args[1]).toBe(fake.sessions.get("t1")?.metadata.sessionId);
		expect(fake.sessions.get("t2")?.metadata.sessionId).toBe("abc-123");
		expect(fake.sessions.get("t2")?.args).toEqual(["--resume", "abc-123"]);
		expect(fake.sessions.get("t3")?.metadata.sessionId).toBe("s-9");
		await agents.openAgentTerminal("codex", "/work/web");
		expect(fake.sessions.get("t4")?.metadata.sessionId).toBeUndefined();
		expect(fake.sessions.get("t2")).toMatchObject({ args: ["--resume", "abc-123"], cols: 100, rows: 40 });
		expect(fake.sessions.get("t3")).toMatchObject({ command: "codex", args: ["resume", "s-9"] });
	});

	it("puts --no-daemon before a Codex resume", async () => {
		onPath.add("codex");
		codexHelp = "--no-daemon";
		try {
			const { agents } = await load();
			await agents.openAgentTerminal("codex", "/work/web", undefined, undefined, "s-9");

			expect(fake.sessions.get("t1")?.args).toEqual(["--no-daemon", "resume", "s-9"]);
		} finally {
			onPath.delete("codex");
			codexHelp = "";
		}
	});

	it("runs a custom agent's command through the login shell", async () => {
		const { agents } = await load();
		const custom = await agents.addCustomAgent({ label: "Aider", command: "aider --yes" });

		await agents.openAgentTerminal(custom.id, "/work/web");

		expect(fake.sessions.get("t1")).toMatchObject({ command: "/bin/zsh", args: ["-lc", "aider --yes"] });
	});

	it("refuses an agent it doesn't know", async () => {
		const { agents } = await load();

		await expect(agents.openAgentTerminal("nope", "/work/web")).rejects.toThrow("Unknown agent: nope");
	});

	it("raises attention when the agent asks, and clears it when the user answers", async () => {
		const { agents, scripts } = await load();
		const events: AgentAttentionEvent[] = [];
		agents.onAgentAttention((event) => events.push(event));
		const { runId } = await agents.openAgentTerminal("claude", "/work/web");

		fake.print("t1", QUESTION);
		expect(events).toEqual([
			{ runId, projectPath: "/work/web", projectName: "web", agentLabel: "Claude", waiting: true, hold: null },
		]);
		expect(await agents.isWaiting(runId)).toBe(true);

		scripts.ptyWrite(runId, "1");
		expect(events).toHaveLength(1);
		scripts.ptyWrite(runId, "\r");
		expect(events.at(-1)).toMatchObject({ waiting: false });
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(fake.sessions.get("t1")?.input).toEqual(["1", "\r"]);
	});

	it("knows about unsent text typed into a session until it is submitted", async () => {
		const { agents, scripts } = await load();
		const { hasUnsentText } = await import("@/platform/unsent-text");
		const { runId } = await agents.openAgentTerminal("claude", "/work/web");

		scripts.ptyWrite(runId, "hello");
		expect(hasUnsentText(runId)).toBe(true);
		scripts.ptyWrite(runId, "\r");
		expect(hasUnsentText(runId)).toBe(false);
	});

	it("stores autopilot's switches in Electron's format and reads them back", async () => {
		const autopilot = await import("@/platform/autopilot");

		await expect(autopilot.autopilotSettings()).resolves.toEqual({ enabled: false, excludedProjects: [] });
		await autopilot.setAutopilot(true);
		await autopilot.setAutopilotProject("/work/api", false);
		await autopilot.setAutopilotProject("/work/api", false);

		expect(JSON.parse(files["/app/agent-autopilot.json"])).toEqual({ enabled: true, excludedProjects: ["/work/api"] });
		await expect(autopilot.setAutopilotProject("/work/api", true)).resolves.toEqual({
			enabled: true,
			excludedProjects: [],
		});
	});

	it("lets autopilot answer a prompt while it is on, and hands it back where it is off", async () => {
		vi.useFakeTimers();
		files["/app/agent-autopilot.json"] = JSON.stringify({ enabled: true, excludedProjects: ["/work/api"] });
		const { agents } = await load();
		const answered: AutopilotAnsweredEvent[] = [];
		const events: AgentAttentionEvent[] = [];
		agents.onAutopilotAnswered((event) => answered.push(event));
		agents.onAgentAttention((event) => events.push(event));
		const web = await agents.openAgentTerminal("claude", "/work/web");
		const api = await agents.openAgentTerminal("claude", "/work/api");

		fake.print("t1", QUESTION);
		fake.print("t2", QUESTION);
		expect(events.map(({ runId }) => runId)).toEqual([api.runId]);

		await vi.advanceTimersByTimeAsync(700);

		expect(answered).toEqual([
			{
				runId: web.runId,
				projectPath: "/work/web",
				projectName: "web",
				agentLabel: "Claude",
				question: "Do you want to proceed?",
				optionLabel: "Yes",
			},
		]);
		expect(fake.sessions.get("t1")?.input).toEqual(["1"]);
		expect(fake.sessions.get("t2")?.input).toEqual([]);
		expect(await agents.isWaiting(web.runId)).toBe(false);
	});

	it("reports the end of a turn once", async () => {
		vi.useFakeTimers();
		const { agents } = await load();
		const done: AgentRunEvent[] = [];
		agents.onAgentDone((event) => done.push(event));
		const { runId } = await agents.openAgentTerminal("claude", "/work/web");

		fake.print("t1", WORKING_FRAME);
		vi.advanceTimersByTime(400);
		fake.print("t1", IDLE_FRAME);
		vi.advanceTimersByTime(30_000);

		expect(done).toEqual([{ runId, projectPath: "/work/web", projectName: "web", agentLabel: "Claude" }]);
	});

	it("marks agents in the session list and keeps hidden runs out of it", async () => {
		const { agents, scripts } = await load();
		const shown = await agents.openAgentTerminal("claude", "/work/web");
		await agents.openAgentTerminal("claude", "/work/web", 120, 30, undefined, true);
		fake.print("t1", QUESTION);

		const sessions = await scripts.listSessions();

		expect(sessions.map(({ runId, isAgent, waiting }) => ({ runId, isAgent, waiting }))).toEqual([
			{ runId: shown.runId, isAgent: true, waiting: true },
		]);
		expect(await agents.isHiddenRun("pty-t2")).toBe(true);
	});

	it("after a reload, closes a leftover assistant instead of listing it", async () => {
		const before = await load();
		const kept = await before.agents.openAgentTerminal("claude", "/work/web");
		const lead = Object.assign(() => ({ args: [], env: {} }), { agentId: "claude", assistant: true });
		const assistant = await before.agents.openAgentTerminal(
			"claude",
			"/work/web",
			120,
			30,
			undefined,
			false,
			undefined,
			lead,
		);
		expect((await before.scripts.listSessions()).map((session) => session.runId)).toEqual([
			kept.runId,
			assistant.runId,
		]);

		fake.reloadPage();
		vi.resetModules();
		vi.useFakeTimers();
		const after = await load();

		expect((await after.scripts.listSessions()).map((session) => session.runId)).toEqual([kept.runId]);
		expect((await fake.api.list()).filter((session) => session.exit === null).map((session) => session.id)).toEqual([
			"t1",
		]);
	});

	it("after a reload, finds agents again and reports one that is still waiting", async () => {
		const before = await load();
		const { runId } = await before.agents.openAgentTerminal("claude", "/work/web");
		await before.agents.openAgentTerminal("claude", "/work/api", 120, 30, undefined, true);
		fake.print("t1", `${WORKING_FRAME}\n${QUESTION}`);

		fake.reloadPage();
		vi.resetModules();
		vi.useFakeTimers();
		const after = await load();
		const events: AgentAttentionEvent[] = [];
		const done: AgentRunEvent[] = [];
		after.agents.onAgentAttention((event) => events.push(event));
		after.agents.onAgentDone((event) => done.push(event));
		await vi.advanceTimersByTimeAsync(0);

		expect(events).toEqual([
			{ runId, projectPath: "/work/web", projectName: "web", agentLabel: "Claude", waiting: true, hold: null },
		]);
		expect(await after.agents.isAgentRun(runId)).toBe(true);
		expect(await after.agents.isHiddenRun("pty-t2")).toBe(true);

		vi.advanceTimersByTime(60_000);
		expect(done).toEqual([]);
	});

	it("forgets an agent when its session ends", async () => {
		const { agents } = await load();
		const { runId } = await agents.openAgentTerminal("claude", "/work/web");

		fake.exit("t1", { code: 0, killed: false });
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(await agents.isAgentRun(runId)).toBe(false);
	});

	it("doesn't notify while the window has focus", async () => {
		const { agents } = await load();
		await agents.openAgentTerminal("claude", "/work/web");

		fake.print("t1", QUESTION);
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(notifications).toEqual([]);
		expect(bounces).toBe(0);
	});

	it("notifies and bounces once when an agent waits in the background", async () => {
		const { agents } = await load();
		const { runId } = await agents.openAgentTerminal("claude", "/work/web");
		focused = false;

		fake.print("t1", QUESTION);
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(notifications).toEqual([
			{ id: `agent-waiting:${runId}`, title: "Claude needs you", body: "web is waiting for a response." },
		]);
		expect(bounces).toBe(1);
	});

	it("notifies when a turn ends in the background, and a click opens that run", async () => {
		vi.useFakeTimers();
		const { agents } = await load();
		const focusedRuns: unknown[] = [];
		agents.onAgentFocus((event) => focusedRuns.push(event));
		const { runId } = await agents.openAgentTerminal("claude", "/work/web");
		focused = false;

		fake.print("t1", WORKING_FRAME);
		vi.advanceTimersByTime(400);
		fake.print("t1", IDLE_FRAME);
		await vi.advanceTimersByTimeAsync(30_000);

		expect(notifications).toEqual([
			{ id: `agent-done:${runId}`, title: "Claude is done", body: "web finished the task you gave it." },
		]);

		for (const handler of clickHandlers) handler(`agent-waiting:${runId}`);
		expect(focusedRuns).toEqual([]);
		for (const handler of clickHandlers) handler(`agent-done:${runId}`);
		expect(focusedRuns).toEqual([{ runId, projectPath: "/work/web" }]);
	});

	it("notifies when an agent fails in the background", async () => {
		const { agents } = await load();
		const { runId } = await agents.openAgentTerminal("claude", "/work/web");
		focused = false;

		fake.exit("t1", { code: 2, killed: false });
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(notifications).toEqual([
			{ id: `agent-exited:${runId}`, title: "Claude failed", body: "web exited with code 2." },
		]);
		expect(bounces).toBe(1);
	});

	it("notifies when an agent exits cleanly before finishing, but not when the user closes it", async () => {
		const { agents } = await load();
		const { runId } = await agents.openAgentTerminal("claude", "/work/web");
		await agents.openAgentTerminal("claude", "/work/api");
		focused = false;

		fake.exit("t1", { code: 0, killed: false });
		fake.exit("t2", { code: null, killed: true });
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(notifications).toEqual([
			{ id: `agent-exited:${runId}`, title: "Claude has stopped", body: "web ended before finishing a task." },
		]);
	});

	it("doesn't add an exit notice after a finished turn was already reported", async () => {
		vi.useFakeTimers();
		const { agents } = await load();
		await agents.openAgentTerminal("claude", "/work/web");
		focused = false;

		fake.print("t1", WORKING_FRAME);
		vi.advanceTimersByTime(400);
		fake.print("t1", IDLE_FRAME);
		await vi.advanceTimersByTimeAsync(30_000);
		fake.exit("t1", { code: 0, killed: false });
		await vi.advanceTimersByTimeAsync(10);

		expect(notifications.map((notification) => notification.title)).toEqual(["Claude is done"]);
	});
});

describe("opt-in Codex swarm lead", () => {
	it("isolates the one-shot handoff and revokes outstanding launches across a same-port restart", async () => {
		const handlers: import("@chain/sdk").AgentServerHandler[] = [];
		vi.doMock("@/platform/agent-server", () => ({
			startAgentServer: async (handler: import("@chain/sdk").AgentServerHandler) => {
				handlers.push(handler);
				return 8899;
			},
			stopAgentServer: async () => {},
		}));
		vi.doMock("@/shared/lib/agents/session-lint", () => ({
			prepareSessionLint: async () => ({ args: [], env: { FAKE_LINT: "enabled" } }),
		}));
		let generation = 0;
		vi.stubGlobal("crypto", {
			getRandomValues: (bytes: Uint8Array) => bytes.fill(++generation),
			randomUUID: () => "00000000-0000-4000-8000-000000000000",
		});
		const subscribe = () => () => {};
		vi.stubGlobal("lazify", {
			onPtyData: subscribe,
			onScriptStatus: subscribe,
			onSessionKilled: subscribe,
			onAgentAttention: subscribe,
			onAgentDone: subscribe,
		});
		const { agents } = await load();
		const server = await import("@/features/agents/lib/swarm/swarm-server");
		const start = vi.spyOn(fake.api, "start");
		const launch = (option?: ReturnType<typeof server.leadLaunch>, id = "codex", resume?: string) =>
			agents.openAgentTerminal(id, "/demo", 80, 24, resume, false, "default", option);
		const token = "01".repeat(24);
		const request = {
			method: "POST",
			path: "/swarm-mcp",
			headers: { Authorization: `Bearer ${token}` },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
		};
		try {
			expect(() => server.leadLaunch("codex")).toThrow();
			await server.startSwarmServer();
			expect(await handlers[0](request)).toMatchObject({ status: 200 });
			const option = server.leadLaunch("codex");
			await expect(launch(option, "claude")).rejects.toThrow();
			const [, launched] = await Promise.all([launch(), launch(option), launch(undefined, "codex", "resume")]);
			await expect(launch(option)).rejects.toThrow();
			const starts = start.mock.calls.map(([input]) => input);
			expect(starts).toHaveLength(3);
			const leads = starts.filter((input) => input.env?.LAZIFY_SWARM_TOKEN);
			expect(leads).toHaveLength(1);
			const launchKey = "02".repeat(24);
			expect(leads[0].env?.LAZIFY_SWARM_TOKEN).toBe(launchKey);
			const localRequest = { ...request, headers: { Authorization: `Bearer ${launchKey}` } };
			expect(option.attach(launched.runId, "/demo")?.runId).toBe(launched.runId);
			expect(await handlers[0](localRequest)).toMatchObject({ status: 200 });
			expect(leads[0].args).toEqual([
				"-c",
				"agents.enabled=false",
				"-c",
				'mcp_servers.lazify-swarm.url="http://127.0.0.1:8899/swarm-mcp"',
				"-c",
				'mcp_servers.lazify-swarm.bearer_token_env_var="LAZIFY_SWARM_TOKEN"',
				"-c",
				"shell_environment_policy.ignore_default_excludes=false",
				"-c",
				"features.shell_snapshot=false",
			]);
			for (const input of starts.filter((other) => other !== leads[0]))
				expect(input.args).not.toContain("agents.enabled=false");
			for (const input of starts) {
				const { env, ...publicOptions } = input;
				expect(JSON.stringify(publicOptions)).not.toContain(token);
				expect(JSON.stringify(publicOptions)).not.toContain(launchKey);
				if (!env?.LAZIFY_SWARM_TOKEN) expect(JSON.stringify(input)).not.toMatch(/lazify-swarm|LAZIFY_SWARM_TOKEN/);
			}
			expect(
				JSON.stringify([
					files,
					notifications,
					await fake.api.list(),
					server.swarmServerState(),
					server.claudeSwarmCommand(false),
					server.claudeSwarmCommand(true),
				]),
			).not.toContain(token);
			const stale = server.leadLaunch("codex");
			await server.stopSwarmServer();
			expect(() => server.leadLaunch("codex")).toThrow();
			expect(await handlers[0](request)).toMatchObject({ status: 401 });
			await server.startSwarmServer();
			expect(await handlers[1](request)).toMatchObject({ status: 401 });
			await expect(launch(stale)).rejects.toThrow();
			expect(start).toHaveBeenCalledTimes(3);
			await launch(server.leadLaunch("codex"));
			expect(start.mock.calls[3][0].env?.LAZIFY_SWARM_TOKEN).toBe("04".repeat(24));
			expect(await handlers[1](localRequest)).toMatchObject({ status: 401 });
			const { launchSwarm } = await import("@/features/agents/lib/swarm/swarm-plan");
			await launchSwarm(
				{
					createWorkspace: (input) => ({ ...input, id: "fake", createdAt: "now" }),
					start: async (input) => (await launch(undefined, input.sourceId)).runId,
				},
				{
					project: {
						projectName: "demo",
						projectPath: "/demo",
					} as import("@/shared/types/lazify").SyncedWorkspaceProject,
					operation: "fake",
					objective: "fake",
					agentId: "codex",
					workers: [{ name: "reader", scope: "src" }],
				},
			);
			expect(start).toHaveBeenCalledTimes(5);
			expect(JSON.stringify(start.mock.calls[4])).not.toMatch(/lazify-swarm|LAZIFY_SWARM_TOKEN/);
			await launch(server.leadLaunch("claude"), "claude");
			const claudeLead = start.mock.calls[5][0];
			const claudeKey = claudeLead.env?.LAZIFY_SWARM_TOKEN as string;
			expect(claudeKey).toMatch(/^[0-9a-f]{48}$/);
			expect(claudeLead.args).toContain("--strict-mcp-config");
			expect(JSON.stringify(claudeLead.args)).toContain("Bearer ${LAZIFY_SWARM_TOKEN}");
			expect(JSON.stringify(claudeLead.args)).not.toContain(claudeKey);
			expect(claudeLead.args).not.toContain("--allowedTools");
			await launch(server.leadLaunch("claude", true), "claude");
			const assistantLead = start.mock.calls[6][0];
			expect(assistantLead.args).toEqual(expect.arrayContaining(["--allowedTools", "mcp__lazify-swarm"]));
			expect(assistantLead.args).toEqual(
				expect.arrayContaining(["--append-system-prompt", expect.stringContaining("Lazify's assistant")]),
			);
			expect(() => server.leadLaunch("unknown-agent")).toThrow();
		} finally {
			await server.stopSwarmServer();
			vi.unstubAllGlobals();
			vi.doUnmock("@/platform/agent-server");
			vi.doUnmock("@/shared/lib/agents/session-lint");
		}
	});
});

describe("account sign-ins", () => {
	it("lists Default and each account with the active one, without any login detail", async () => {
		files["/app/agent-accounts.json"] = JSON.stringify({ accounts: [{ id: "work", label: "Work" }], activeId: "work" });
		files["/Users/dev/.claude.json"] = JSON.stringify({ oauthAccount: { emailAddress: "fake@example.invalid" } });
		files["/app/agent-accounts/work/codex/auth.json"] = JSON.stringify({ OPENAI_API_KEY: "fake-key-value" });
		const { agents } = await load();

		const accounts = await agents.listAccountSignIns();

		expect(accounts).toEqual([
			{ id: "default", label: "Default", active: false, signIn: { claude: "signed_in", codex: "signed_out" } },
			{ id: "work", label: "Work", active: true, signIn: { claude: "signed_out", codex: "signed_in" } },
		]);
		expect(JSON.stringify(accounts)).not.toMatch(/fake/);
	});
});
