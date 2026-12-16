import { describe, expect, it, vi } from "vitest";

import type { AgentUsageReport } from "@/shared/types/agents";

import { appFolders, nodeFolders } from "../../../platform/node-folders";
import { exercise, respond } from "./agent-usage.scenarios";

vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));
vi.mock("@/platform/exec", () => ({
	currentOs: async () => "macos",
	environmentVariable: async (name: string) => process.env[name] ?? null,
	execFile: async () => {
		throw new Error("no keychain");
	},
}));
vi.mock("@/platform/http", () => ({
	getJson: async (url: string, headers: Record<string, string>) => {
		const response = respond(url, headers);
		return { ok: response.status < 300, headers: response.headers, data: response.body };
	},
}));

const api = {
	...(await import("@/shared/lib/agents/agent-usage")),
	...(await import("@/shared/lib/agents/agent-limits-store")),
};

describe("agent usage golden", () => {
	it("reports the same usage", async () => {
		const results = await exercise(api, { useUserData: (folder) => (appFolders.data = folder) });
		// Electron predates the per-account estimate warning. The fixture has
		// anonymous Claude messages and no Codex rollout ID. Assert the exact
		// extension before comparing every other field with the original golden.
		const expected: Record<string, string[]> = {
			everything: ["claude", "codex"],
			sinceOpened: ["claude"],
			afterAppend: ["claude"],
		};
		expect(Object.keys(results).sort()).toEqual(["budgets", ...Object.keys(expected)].sort());
		expect(results.budgets).toMatchSnapshot("budgets");
		for (const [name, estimated] of Object.entries(expected)) {
			const report = results[name] as AgentUsageReport;
			const flagged = report.agents.filter((row) => Object.hasOwn(row, "uncertain"));
			expect(flagged.map((row) => [row.agentId, row.uncertain])).toStrictEqual(estimated.map((id) => [id, true]));
			const agents = report.agents.map(({ uncertain: _checked, ...row }) => row);
			expect({ ...report, agents }).toMatchSnapshot(name);
		}
	});
});
