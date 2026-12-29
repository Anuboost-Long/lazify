// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { handoffTool } from "@/features/agents/lib/assistant/handoff/handoff-tool";
import { requestApproval } from "@/features/agents/lib/swarm/swarm-approval";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";
import { prepareHandoff } from "@/shared/lib/agents/handoff/handoff";

vi.mock("@/platform/agents", () => ({ agentRunAccount: async (id: string) => (id === "r" ? "a" : null) }));
vi.mock("@/shared/lib/agents/handoff/handoff", () => ({ prepareHandoff: vi.fn() }));
vi.mock("@/features/agents/lib/swarm/swarm-approval", () => ({ requestApproval: vi.fn() }));
afterEach(() => {
	clearLeaders();
	vi.clearAllMocks();
});

function setup() {
	vi.mocked(requestApproval).mockResolvedValue("approved");
	const port = {
		list: () => [
			{
				runId: "r",
				sessionId: "s",
				sourceId: "claude",
				projectPath: "/p",
				projectName: "P",
				title: "Fix",
				exited: false,
			},
		],
		start: vi.fn(async (_input: unknown) => "new"),
		paste: vi.fn(),
	};
	const host = {
		leader: reserveLeader("key", "codex").bind("lead", "/p"),
		sessions: () => port,
		accounts: async () => [
			{ id: "a", label: "Home" },
			{ id: "b", label: "Work" },
		],
		agents: async () => ["claude", "codex"].map((id) => ({ id, available: true })),
	} as unknown as SwarmHost;
	return {
		port,
		run: (toAccount: string, toAgent?: string) => handoffTool.run({ runId: "r", toAccount, toAgent }, host),
	};
}

it("resumes the returned transcript on the named account with the original agent", async () => {
	const { run, port } = setup();
	vi.mocked(prepareHandoff).mockResolvedValue({
		method: "transcript",
		agentId: "claude",
		accountId: "b",
		sessionId: "resume",
	});
	await run("work");
	expect(prepareHandoff).toHaveBeenCalledWith({
		agentId: "claude",
		sessionId: "s",
		projectPath: "/p",
		fromAccountId: "a",
		toAccountId: "b",
		toAgentId: "claude",
	});
	expect(port.start).toHaveBeenCalledWith({
		projectPath: "/p",
		title: "Fix",
		agentId: "claude",
		accountId: "b",
		resumeSessionId: "resume",
	});
	expect(port.paste).not.toHaveBeenCalled();
});

it.each(["approved", "declined"] as const)("handles a %s brief when switching agents", async (answer) => {
	const { run, port } = setup();
	vi.mocked(prepareHandoff).mockResolvedValue({
		method: "brief",
		agentId: "codex",
		accountId: "b",
		prompt: "Continue fixing",
	});
	vi.mocked(requestApproval).mockResolvedValue(answer);
	const pending = run("b", "codex");
	if (answer === "approved") {
		await pending;
		expect(port.start.mock.calls[0]?.[0]).toStrictEqual({
			projectPath: "/p",
			title: "Fix",
			agentId: "codex",
			accountId: "b",
		});
		expect(port.paste).toHaveBeenCalledWith("new", "Continue fixing");
	} else {
		await expect(pending).rejects.toThrow("Approval declined");
		expect(prepareHandoff).not.toHaveBeenCalled();
		expect(port.start).not.toHaveBeenCalled();
		expect(port.paste).not.toHaveBeenCalled();
	}
	expect(requestApproval).toHaveBeenCalledWith(
		expect.objectContaining({ message: expect.stringMatching(/Home.*Work.*codex/) }),
	);
});

function withSignIns(extra: object[] = []) {
	vi.mocked(requestApproval).mockResolvedValue("approved");
	const port = {
		list: () => [{ runId: "r", sessionId: "s", sourceId: "claude", projectPath: "/p", title: "Fix", exited: false }],
		start: vi.fn(async () => "new"),
		paste: vi.fn(),
	};
	const host = {
		leader: reserveLeader("key", "codex").bind("lead", "/p"),
		sessions: () => port,
		accounts: async () => [
			{ id: "a", label: "Home", signIn: { claude: "signed_in", codex: "signed_out" } },
			...(extra.length ? extra : [{ id: "b", label: "Work", signIn: { claude: "signed_out", codex: "signed_in" } }]),
		],
		agents: async () => ["claude", "codex"].map((id) => ({ id, available: true })),
	} as unknown as SwarmHost;
	return {
		port,
		run: (toAccount: string, toAgent?: string) => handoffTool.run({ runId: "r", toAccount, toAgent }, host),
	};
}

it.each([
	["work", undefined, /Work.*claude.*Home/],
	["home", "codex", /Home.*codex.*Work/],
])("refuses a handoff to %s where the destination agent is signed out", async (toAccount, toAgent, message) => {
	const { run, port } = withSignIns();
	await expect(run(toAccount, toAgent)).rejects.toThrow(message);
	expect(requestApproval).not.toHaveBeenCalled();
	expect(prepareHandoff).not.toHaveBeenCalled();
	expect(port.start).not.toHaveBeenCalled();
});

it("judges the destination by the agent being switched to", async () => {
	const { run, port } = withSignIns();
	vi.mocked(prepareHandoff).mockResolvedValue({ method: "brief", agentId: "codex", accountId: "b", prompt: "Go" });
	await run("work", "codex");
	expect(port.start).toHaveBeenCalledWith(expect.objectContaining({ agentId: "codex", accountId: "b" }));
});

it.each([
	["default", "signed_in"],
	["b", "unknown"],
])("allows a handoff to the %s account whose sign-in is %s", async (accountId, state) => {
	const { run, port } = withSignIns([{ id: accountId, label: "Next", signIn: { claude: state } }]);
	vi.mocked(prepareHandoff).mockResolvedValue({ method: "transcript", agentId: "claude", accountId, sessionId: "n" });
	await run(accountId);
	expect(requestApproval).toHaveBeenCalledOnce();
	expect(port.start).toHaveBeenCalledWith(expect.objectContaining({ accountId }));
});
