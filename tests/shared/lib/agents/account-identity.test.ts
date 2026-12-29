import { beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, string>();
const unreadable = new Set<string>();

vi.mock("@/platform/exec", () => ({ environmentVariable: async () => "/home/me" }));
vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/data",
	readTextFile: async (path: string) => {
		if (unreadable.has(path)) throw new Error("PERMISSION_DENIED");
		return files.get(path) ?? null;
	},
}));

const { accountSignIn, readAccountIdentity } = await import("@/shared/lib/agents/account-identity");

const jwt = (claims: object) =>
	`header.${btoa(JSON.stringify(claims)).replaceAll("+", "-").replaceAll("/", "_")}.signature`;

beforeEach(() => {
	files.clear();
	unreadable.clear();
});

describe("account identity", () => {
	it("reads Claude's email and organisation from its own settings file", async () => {
		files.set(
			"/home/me/.claude.json",
			JSON.stringify({ oauthAccount: { emailAddress: "a@example.com", organizationName: "Acme" } }),
		);

		expect(await readAccountIdentity("claude", "default")).toEqual({ email: "a@example.com", plan: "Acme" });
	});

	it("looks inside the account's own folder for a named account", async () => {
		files.set(
			"/data/agent-accounts/work/claude/.claude.json",
			JSON.stringify({ oauthAccount: { emailAddress: "w@example.com" } }),
		);

		expect(await readAccountIdentity("claude", "work")).toEqual({ email: "w@example.com", plan: null });
		expect(await readAccountIdentity("claude", "default")).toEqual({ email: null, plan: null });
	});

	it("takes only the email and plan claims out of Codex's sign-in token", async () => {
		const id_token = jwt({ email: "c@example.com", "https://api.openai.com/auth": { chatgpt_plan_type: "plus" } });
		files.set(
			"/data/agent-accounts/work/codex/auth.json",
			JSON.stringify({ tokens: { id_token, access_token: "secret" } }),
		);

		const identity = await readAccountIdentity("codex", "work");

		expect(identity).toEqual({ email: "c@example.com", plan: "plus" });
		expect(JSON.stringify(identity)).not.toContain("secret");
	});

	it("reports nobody for a missing, unreadable or unsupported source", async () => {
		files.set("/home/me/.codex/auth.json", "{not json");

		expect(await readAccountIdentity("codex", "default")).toEqual({ email: null, plan: null });
		expect(await readAccountIdentity("claude", "ghost")).toEqual({ email: null, plan: null });
		expect(await readAccountIdentity("custom-thing", "default")).toEqual({ email: null, plan: null });
	});
});

const LOGINS = [
	{
		agentId: "claude",
		accountId: "default",
		path: "/home/me/.claude.json",
		login: { oauthAccount: { emailAddress: "a@example.com" } },
	},
	{
		agentId: "claude",
		accountId: "work",
		path: "/data/agent-accounts/work/claude/.claude.json",
		login: { oauthAccount: { emailAddress: "w@example.com" } },
	},
	{
		agentId: "codex",
		accountId: "default",
		path: "/home/me/.codex/auth.json",
		login: { tokens: { id_token: jwt({ email: "c@example.com" }), access_token: "fake-only" } },
	},
	{
		agentId: "codex",
		accountId: "work",
		path: "/data/agent-accounts/work/codex/auth.json",
		login: { tokens: { id_token: jwt({ email: "d@example.com" }), access_token: "fake-only" } },
	},
];

describe("account sign-in", () => {
	it.each(LOGINS)("reads $agentId's login for the $accountId account", async ({ agentId, accountId, path, login }) => {
		expect(await accountSignIn(agentId, accountId)).toBe("signed_out");

		files.set(path, JSON.stringify(login));
		expect(await accountSignIn(agentId, accountId)).toBe("signed_in");

		files.set(path, "{not json");
		expect(await accountSignIn(agentId, accountId)).toBe("unknown");

		unreadable.add(path);
		expect(await accountSignIn(agentId, accountId)).toBe("unknown");
	});

	it("counts a Codex API key as signed in", async () => {
		files.set("/home/me/.codex/auth.json", JSON.stringify({ OPENAI_API_KEY: "fake-only", tokens: null }));

		expect(await accountSignIn("codex", "default")).toBe("signed_in");
	});

	it("keeps each agent's login separate within one account", async () => {
		files.set(
			"/data/agent-accounts/work/claude/.claude.json",
			JSON.stringify({ oauthAccount: { emailAddress: "w@example.com" } }),
		);

		expect(await accountSignIn("claude", "work")).toBe("signed_in");
		expect(await accountSignIn("codex", "work")).toBe("signed_out");
	});

	it("can't tell for an unsupported or custom agent", async () => {
		expect(await accountSignIn("custom-thing", "default")).toBe("unknown");
		expect(await accountSignIn("custom-thing", "work")).toBe("unknown");
	});
});
