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
