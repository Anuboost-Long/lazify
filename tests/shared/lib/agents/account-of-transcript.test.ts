import { expect, it, vi } from "vitest";

import * as files from "@/platform/folders";
import { accountOfTranscript, listAgentSessions } from "@/shared/lib/agents/agent-sessions";

vi.mock("@/shared/lib/agents/accounts-store", () => ({
	agentHomes: async () => [
		{ accountId: "default", folder: "/a" },
		{ accountId: "work", folder: "/b" },
	],
}));
vi.mock("@/platform/folders", () => ({
	listFolder: vi.fn(async () => []),
	pathExists: vi.fn(async (path: string) => path === "/b/projects/-dev-my-app/s1.jsonl"),
	readFileSlice: vi.fn(async () => new Uint8Array()),
}));

it("finds the account that holds a session without listing recent ones", async () => {
	expect(await accountOfTranscript("claude", "/dev/my_app", "s1")).toBe("work");
	expect(await accountOfTranscript("claude", "/dev/my_app", "gone")).toBeNull();
	expect(files.listFolder).not.toHaveBeenCalled();
});

it("lists only the account it was asked for", async () => {
	await listAgentSessions("/dev/my_app", 15, "work");
	expect(vi.mocked(files.listFolder).mock.calls.every(([path]) => path.startsWith("/b/"))).toBe(true);
});
