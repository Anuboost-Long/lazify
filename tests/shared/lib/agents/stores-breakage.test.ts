import { beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, string>();
let refuseReads = false;

vi.mock("@/platform/exec", () => ({ environmentVariable: async () => "/home/me" }));
vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/data",
	readTextFile: async (path: string) => {
		if (refuseReads) throw new Error("permission denied");
		return files.get(path) ?? null;
	},
	writeTextFile: async (path: string, text: string) => {
		await Promise.resolve();
		files.set(path, text);
	},
	createFolder: async () => undefined,
}));

const accounts = await import("@/shared/lib/agents/accounts-store");
const customAgents = await import("@/shared/lib/agents/custom-agents-store");
const budgets = await import("@/shared/lib/agents/agent-limits-store");
const formatter = await import("@/shared/lib/formatting/formatter-settings");
const trust = await import("@/shared/lib/agents/folder-trust");

const ACCOUNTS = "/data/agent-accounts.json";
const CUSTOM = "/data/custom-agents.json";

beforeEach(() => {
	files.clear();
	refuseReads = false;
});

describe("a store that can't be read right now", () => {
	it.each([
		["add", () => accounts.addAgentAccount("New")],
		["rename", () => accounts.renameAgentAccount("work", "New")],
		["remove", () => accounts.removeAgentAccount("work")],
		["choose", () => accounts.setActiveAgentAccount("work")],
	])("isn't replaced with an empty list by an account %s", async (_name, change) => {
		const saved = JSON.stringify({ accounts: [{ id: "work", label: "Work" }], activeId: "work" });
		files.set(ACCOUNTS, saved);
		refuseReads = true;

		await expect(change()).rejects.toThrow();

		expect(files.get(ACCOUNTS)).toBe(saved);
	});

	it("keeps a damaged accounts file for recovery", async () => {
		files.set(ACCOUNTS, '{"accounts":[{"id":"work"');

		await expect(accounts.addAgentAccount("New")).rejects.toThrow();

		expect(files.get(ACCOUNTS)).toBe('{"accounts":[{"id":"work"');
		expect(await accounts.listAgentAccounts()).toEqual({ accounts: [], activeId: "default" });
	});

	it("keeps the formatter's other settings", async () => {
		const saved = JSON.stringify({ mode: "auto", defaults: { tabWidth: 8 } });
		files.set("/data/code-formatter.json", saved);
		refuseReads = true;

		await expect(formatter.setOrganizeImports(false)).rejects.toThrow();

		expect(files.get("/data/code-formatter.json")).toBe(saved);
	});

	it("keeps the custom agents", async () => {
		const saved = JSON.stringify([{ id: "custom-a", label: "A", command: "a" }]);
		files.set(CUSTOM, saved);
		refuseReads = true;

		await expect(customAgents.addCustomAgent({ label: "B", command: "b" })).rejects.toThrow();
		await expect(customAgents.removeCustomAgent("custom-a")).rejects.toThrow();

		expect(files.get(CUSTOM)).toBe(saved);
	});
});

describe("changes made at the same moment", () => {
	it("keeps both new accounts, each with its own id", async () => {
		await Promise.all([accounts.addAgentAccount("Work"), accounts.addAgentAccount("Work")]);

		expect((await accounts.listAgentAccounts()).accounts.map((account) => account.id)).toEqual(["work", "work-2"]);
	});

	it("keeps both custom agents", async () => {
		await Promise.all([
			customAgents.addCustomAgent({ label: "A", command: "a" }),
			customAgents.addCustomAgent({ label: "B", command: "b" }),
		]);

		expect(await customAgents.listCustomAgents()).toHaveLength(2);
	});

	it("keeps both token budgets", async () => {
		await Promise.all([budgets.setAgentBudget("claude", 5), budgets.setAgentBudget("codex", 6)]);

		expect(await budgets.listAgentBudgets()).toEqual({ claude: 5, codex: 6 });
	});

	it("keeps both formatter changes", async () => {
		await Promise.all([formatter.setFormatterMode("auto"), formatter.setOrganizeImports(false)]);

		expect(await formatter.getFormatterSettings()).toMatchObject({ mode: "auto", organizeImports: false });
	});

	it("trusts both folders", async () => {
		await Promise.all([trust.trustClaudeFolder("default", "/a"), trust.trustClaudeFolder("default", "/b")]);

		expect(await trust.claudeFolderTrust("default", "/a")).toBe("trusted");
		expect(await trust.claudeFolderTrust("default", "/b")).toBe("trusted");
	});
});

it("gives an account with a very long name a folder the disk accepts", async () => {
	const { id, label } = await accounts.addAgentAccount("Client ".repeat(60));

	expect(label.length).toBeGreaterThan(400);
	expect(id.length).toBeLessThanOrEqual(64);
	expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
});

it("falls back to usable formatter numbers when the saved ones would stop every file from formatting", async () => {
	files.set("/data/code-formatter.json", JSON.stringify({ defaults: { printWidth: -1, tabWidth: 2.5 } }));

	expect((await formatter.getFormatterSettings()).defaults).toMatchObject({ printWidth: 100, tabWidth: 2 });
});
