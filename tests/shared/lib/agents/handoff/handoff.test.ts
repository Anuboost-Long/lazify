import { beforeEach, expect, it, vi } from "vitest";

import * as files from "@/platform/folders";
import { prepareHandoff } from "@/shared/lib/agents/handoff/handoff";

vi.mock("@/shared/lib/agents/accounts-store", () => ({
	DEFAULT_ACCOUNT_ID: "default",
	agentHomes: async () => [
		{ accountId: "default", folder: "/a" },
		{ accountId: "work", folder: "/b" },
	],
}));
vi.mock("@/platform/folders", () => ({
	createFolder: vi.fn(),
	readTextFile: vi.fn(),
	writeTextFile: vi.fn(),
	movePath: vi.fn(),
	deletePath: vi.fn(),
	pathExists: vi.fn(),
	listFolderTree: vi.fn(),
}));
const input = {
	agentId: "claude",
	toAgentId: "claude",
	fromAccountId: "default",
	toAccountId: "work",
	projectPath: "/dev/a.b",
	sessionId: "abc",
};
const destination = "/b/projects/-dev-a-b/abc.jsonl";
const raw = [
	{ type: "user", message: { content: "first request" } },
	...Array.from({ length: 21 }, (_, i) => ({
		type: i % 2 ? "user" : "assistant",
		message: { content: [{ type: "text", text: "turn-" + i + "!" }] },
	})),
	{ type: "user", message: { content: [{ type: "tool_result", content: "private" }] } },
	{ type: "assistant", message: { content: "sk-123456789abcdef" } },
]
	.map((r) => JSON.stringify(r))
	.join("\n");
beforeEach(() => {
	vi.resetAllMocks();
	vi.mocked(files.readTextFile).mockResolvedValue(raw);
	vi.mocked(files.pathExists).mockResolvedValue(false);
});
it("copies only the transcript to the named home", async () => {
	expect(await prepareHandoff(input)).toEqual({
		method: "transcript",
		agentId: "claude",
		accountId: "work",
		sessionId: "abc",
	});
	expect(files.readTextFile).toHaveBeenCalledExactlyOnceWith("/a/projects/-dev-a-b/abc.jsonl");
	const temp = vi.mocked(files.writeTextFile).mock.calls[0]![0];
	expect(files.writeTextFile).toHaveBeenCalledExactlyOnceWith(temp, raw);
	expect(files.movePath).toHaveBeenCalledWith(temp, destination);
});
it("finds a project whose path has spaces and underscores", async () => {
	await prepareHandoff({ ...input, projectPath: "/dev/Get AI_Working" });
	expect(files.readTextFile).toHaveBeenCalledExactlyOnceWith("/a/projects/-dev-Get-AI-Working/abc.jsonl");
});
it.each([{ toAccountId: "default", fromAccountId: "work" }, { toAgentId: "codex" }, {}])(
	"uses a filtered brief for %o",
	async (options) => {
		vi.mocked(files.pathExists).mockResolvedValue(true);
		const result = await prepareHandoff({ ...input, ...options });
		if (result.method !== "brief") throw Error("Expected brief");
		expect(result.prompt).toContain("first request");
		expect(result.prompt).toContain("turn-2!");
		expect(result.prompt).toContain("[redacted]");
		expect(result.prompt).not.toMatch(/turn-[01]!|private|sk-/);
		expect(result.prompt.match(/^(user|assistant):/gm)).toHaveLength(20);
		expect(files.writeTextFile).not.toHaveBeenCalled();
	},
);
it("keeps a concurrent destination", async () => {
	vi.mocked(files.pathExists).mockResolvedValueOnce(false).mockResolvedValue(true);
	vi.mocked(files.movePath).mockRejectedValue(new Error("exists"));
	expect((await prepareHandoff(input)).method).toBe("brief");
	expect(files.deletePath).toHaveBeenCalledWith(vi.mocked(files.writeTextFile).mock.calls[0]![0]);
});
it("reads Codex rollout messages", async () => {
	vi.mocked(files.listFolderTree).mockResolvedValue([
		{ kind: "file", path: "/a/sessions/2026/rollout-date-abc.jsonl", size: 100, modifiedMs: 0 },
	]);
	vi.mocked(files.readTextFile).mockResolvedValue(
		JSON.stringify({ type: "event_msg", payload: { type: "user_message", message: "fix tests" } }),
	);
	expect(await prepareHandoff({ ...input, agentId: "codex" })).toMatchObject({
		method: "brief",
		prompt: expect.stringContaining("fix tests"),
	});
	expect(files.writeTextFile).not.toHaveBeenCalled();
});
