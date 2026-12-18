import { beforeEach, expect, it, vi } from "vitest";

const files = new Map<string, string>();
vi.mock("@/platform/folders", () => ({ readTextFile: async (path: string) => files.get(path) ?? null }));
vi.mock("@/shared/lib/agents/accounts-store", () => ({
	DEFAULT_ACCOUNT_ID: "default",
	agentHomes: async () => [
		{ accountId: "default", folder: "/home/me/.claude" },
		{ accountId: "amn", folder: "/data/agent-accounts/amn/claude" },
	],
}));

import { claudeFolderTrust } from "@/shared/lib/agents/folder-trust";

const config = (projects: Record<string, unknown>) => JSON.stringify({ projects });

beforeEach(() => files.clear());

it("reads Default from ~/.claude.json and other accounts from their own folder", async () => {
	files.set("/home/me/.claude.json", config({ "/work/app": { hasTrustDialogAccepted: true } }));
	files.set("/data/agent-accounts/amn/claude/.claude.json", config({ "/work/app": { hasTrustDialogAccepted: false } }));

	expect(await claudeFolderTrust("default", "/work/app")).toBe("trusted");
	expect(await claudeFolderTrust("amn", "/work/app")).toBe("untrusted");
});

it("counts a trusted parent folder", async () => {
	files.set("/home/me/.claude.json", config({ "/work": { hasTrustDialogAccepted: true } }));
	expect(await claudeFolderTrust("default", "/work/app/sub")).toBe("trusted");
});

it("is untrusted when the account has never run Claude, unknown when the file is broken or the account is", async () => {
	expect(await claudeFolderTrust("amn", "/work/app")).toBe("untrusted");
	files.set("/data/agent-accounts/amn/claude/.claude.json", "{not json");
	expect(await claudeFolderTrust("amn", "/work/app")).toBe("unknown");
	expect(await claudeFolderTrust("ghost", "/work/app")).toBe("unknown");
});
