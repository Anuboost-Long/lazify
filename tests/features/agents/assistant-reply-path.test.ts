// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { startAgentNotices, trackHandoff } from "@/features/agents/lib/assistant/notices/agent-notices";
import { assistantSayTool, dismissSay } from "@/features/agents/lib/assistant/say/assistant-say";
import { sessionTools } from "@/features/agents/lib/assistant/sessions/session-tools";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";
import { markStage } from "@/shared/lib/agents/assistant-timing";

vi.mock("@/shared/lib/agents/assistant-timing", () => ({ markStage: vi.fn() }));
vi.mock("@/platform/assistant-notify", () => ({ notifyWhenAway: async () => undefined }));

afterEach(() => {
	dismissSay();
	clearLeaders();
	vi.unstubAllGlobals();
});

it("marks only accepted replies and advertises the limit", async () => {
	const leader = reserveLeader("key", "claude", true).bind("lead", "/p")!;
	const host = { leader } as SwarmHost;
	expect(assistantSayTool.description).toContain("280 characters");
	await expect(assistantSayTool.run({ text: "x".repeat(281) }, host)).rejects.toThrow();
	await assistantSayTool.run({ text: "Done" }, host);
	expect(markStage).toHaveBeenCalledExactlyOnceWith("reply-shown");
});

it.each([
	["done", "done", 0],
	["busy", "done", 1],
	["x".repeat(4200), "x".repeat(4200), 1],
] as const)("checks whether the assistant read the finished output (case %#)", async (initial, final, notices) => {
	let done!: (event: { runId: string }) => Promise<void>;
	vi.stubGlobal("lazify", {
		onAgentDone: (fn: typeof done) => {
			done = fn;
			return vi.fn();
		},
		onAgentAttention: () => vi.fn(),
		onSessionKilled: () => vi.fn(),
		onScriptStatus: () => vi.fn(),
	});
	const tell = vi.fn();
	const stop = startAgentNotices(tell);
	try {
		const leader = reserveLeader("key", "claude", true).bind("lead", "/p")!;
		const runId = "worker";
		trackHandoff({ leader, runId, label: "Test", projectName: "App" });
		const backlog = vi.fn().mockResolvedValueOnce(initial).mockResolvedValue(final);
		const host = { leader, sessions: () => ({ list: () => [{ runId }], backlog }) } as unknown as SwarmHost;
		await sessionTools.find((tool) => tool.name === "agent_read")!.run({ runId, since: 0 }, host);
		await done({ runId });
		expect(tell).toHaveBeenCalledTimes(notices);
	} finally {
		stop();
	}
});
