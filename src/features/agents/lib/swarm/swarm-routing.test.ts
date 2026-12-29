import { afterEach, expect, it, vi } from "vitest";

import type { SwarmAccount } from "./swarm-accounts";
import { requestApproval } from "./swarm-approval";
import { forgetRuns } from "./swarm-runs";
import { swarmTools, type SwarmHost } from "./swarm-tools";

vi.mock("./swarm-approval", () => ({ requestApproval: vi.fn(async () => "approved") }));
afterEach(() => {
	forgetRuns();
	vi.clearAllMocks();
});

let workspaces = 0;

function setup(accounts: SwarmAccount[]) {
	const started: { sourceId: string; accountId?: string }[] = [];
	const host = {
		projects: () => [{ projectName: "Demo", projectPath: "/w/demo" }],
		agents: async () => [
			{ id: "claude", label: "Claude", available: true },
			{ id: "codex", label: "Codex", available: true },
		],
		accounts: async () => accounts,
		launcher: {
			createWorkspace: (input: object) => ({ ...input, id: `w${++workspaces}`, createdAt: "now" }),
			start: async (input: { sourceId: string; accountId?: string; title: string }) => {
				started.push({ sourceId: input.sourceId, accountId: input.accountId });
				return `run-${input.title}-${started.length}-${workspaces}`;
			},
		},
	} as unknown as SwarmHost;
	const call = (name: string, args: object) =>
		swarmTools.find((tool) => tool.name === name)!.run(args as Record<string, unknown>, host);
	const start = (...workers: object[]) =>
		call("swarm_start", {
			project: "Demo",
			operation: "Op",
			objective: "Goal",
			agentId: "claude",
			workers: workers.map((worker, index) => ({ name: `W${index}`, scope: `s${index}`, ...worker })),
		});
	return { start, call, started };
}

it("refuses a worker without a kind, naming it and the choices, before approval", async () => {
	const { start, started } = setup([]);
	await expect(start({ kind: "logic" }, {})).rejects.toThrow(/Worker "W1".*logic.*claude.*ui.*codex.*other.*any agent/);
	expect(requestApproval).not.toHaveBeenCalled();
	expect(started).toEqual([]);
});

it("still enforces routing when no accounts are listed", async () => {
	await expect(setup([]).start({ kind: "ui" })).rejects.toThrow('goes to the "codex" agent');
	expect(requestApproval).not.toHaveBeenCalled();
});
