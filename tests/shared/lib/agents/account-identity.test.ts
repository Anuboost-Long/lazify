import { beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, string>();

vi.mock("@/platform/exec", () => ({ environmentVariable: async () => "/home/me" }));
vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/data",
	readTextFile: async (path: string) => files.get(path) ?? null,
}));

const { readAccountIdentity } = await import("@/shared/lib/agents/account-identity");

const jwt = (claims: object) =>
	`header.${btoa(JSON.stringify(claims)).replaceAll("+", "-").replaceAll("/", "_")}.signature`;

beforeEach(() => files.clear());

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
