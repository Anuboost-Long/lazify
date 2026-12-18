import { beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, string>();
const createdFolders: string[] = [];

vi.mock("@/platform/exec", () => ({ environmentVariable: async () => "/home/me" }));
vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/data",
	readTextFile: async (path: string) => files.get(path) ?? null,
	writeTextFile: async (path: string, text: string) => void files.set(path, text),
	createFolder: async (path: string) => void createdFolders.push(path),
}));

const {
	accountEnvFor,
	agentHomes,
	addAgentAccount,
	listAgentAccounts,
	removeAgentAccount,
	renameAgentAccount,
	setActiveAgentAccount,
} = await import("@/shared/lib/agents/accounts-store");

beforeEach(() => {
	files.clear();
	createdFolders.length = 0;
});

describe("agent accounts", () => {
	it("starts on the default account with none added", async () => {
		expect(await listAgentAccounts()).toEqual({ accounts: [], activeId: "default" });
	});

	it("activates a new account and keeps ids unique", async () => {
		await addAgentAccount("Work");
		const second = await addAgentAccount("work");

		expect(second.id).toBe("work-2");
		expect((await listAgentAccounts()).activeId).toBe("work-2");
	});

	it("renames only the label, so the id and folder stay", async () => {
		await addAgentAccount("Work");
		await renameAgentAccount("work", "  Client  ");

		expect((await listAgentAccounts()).accounts).toEqual([{ id: "work", label: "Client" }]);
		expect(await accountEnvFor("claude", "work")).toEqual({ CLAUDE_CONFIG_DIR: "/data/agent-accounts/work/claude" });
	});

	it("ignores an empty name or an unknown account when renaming", async () => {
		await addAgentAccount("Work");
		await renameAgentAccount("work", "   ");
		await renameAgentAccount("ghost", "Other");

		expect((await listAgentAccounts()).accounts).toEqual([{ id: "work", label: "Work" }]);
	});

	it("falls back to default when the active account is removed or unknown", async () => {
		await addAgentAccount("Work");
		await removeAgentAccount("work");
		expect((await listAgentAccounts()).activeId).toBe("default");

		await setActiveAgentAccount("ghost");
		expect((await listAgentAccounts()).activeId).toBe("default");
	});

	it("sets no environment for the default account or an agent without a config folder", async () => {
		await addAgentAccount("Work");

		expect(await accountEnvFor("claude", "default")).toEqual({});
		expect(await accountEnvFor("custom-thing", "work")).toEqual({});
		expect(createdFolders).toEqual([]);
	});

	it("points each agent at its own folder inside the account", async () => {
		expect(await accountEnvFor("claude", "work")).toEqual({
			CLAUDE_CONFIG_DIR: "/data/agent-accounts/work/claude",
		});
		expect(await accountEnvFor("codex", "work")).toEqual({ CODEX_HOME: "/data/agent-accounts/work/codex" });
		expect(createdFolders).toHaveLength(2);
	});

	it("lists the agent's own home first, then each account's folder, creating nothing", async () => {
		await addAgentAccount("Work");

		expect(await agentHomes("codex")).toEqual([
			{ accountId: "default", folder: "/home/me/.codex" },
			{ accountId: "work", folder: "/data/agent-accounts/work/codex" },
		]);
		expect(await agentHomes("custom-thing")).toEqual([]);
		expect(createdFolders).toEqual([]);
	});
});
