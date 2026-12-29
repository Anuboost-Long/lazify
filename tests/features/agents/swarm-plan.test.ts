import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import {
	MAX_WORKERS,
	launchSwarm,
	normalizedScope,
	planProblem,
	scopeProblem,
	scopesOverlap,
	workerInstruction,
} from "@/features/agents/lib/swarm/swarm-plan";

const agents = [
	{ id: "claude", label: "Claude", available: true },
	{ id: "codex", label: "Codex", available: false },
];
const plan = (workers: { name: string; scope: string }[], agentId = "claude") => ({
	operation: "Refactor",
	objective: "Split the API",
	agentId,
	workers,
});

describe("swarm scope validation", () => {
	it("normalizes leading ./ and trailing slashes", () => {
		expect(normalizedScope(" ./src/api/ ")).toBe("src/api");
	});

	it("flags equal and nested scopes but not siblings", () => {
		expect(scopesOverlap(["src", "src/api"])).toBe(true);
		expect(scopesOverlap(["src/api", "src/api"])).toBe(true);
		expect(scopesOverlap(["src/api", "src/apiv2"])).toBe(false);
		expect(scopeProblem(["src", "tests"])).toBeNull();
		expect(scopeProblem(["src", ""])).toMatch(/exclusive/);
	});

	it("refuses bad plans with a message that says how to fix them", () => {
		const ok = [{ name: "A", scope: "src" }];
		expect(planProblem(plan(ok), agents)).toBeNull();
		expect(planProblem(plan(ok, "codex"), agents)).toMatch(/swarm_agents/);
		expect(planProblem(plan([]), agents)).toMatch(/at least one/);
		expect(planProblem(plan([{ name: " ", scope: "src" }]), agents)).toMatch(/name/);
		expect(planProblem(plan([{ name: "A", scope: "../etc" }]), agents)).toMatch(/inside the project/);
		expect(planProblem(plan([{ name: "A", scope: "/etc" }]), agents)).toMatch(/inside the project/);
		const many = Array.from({ length: MAX_WORKERS + 1 }, (_, index) => ({ name: `W${index}`, scope: `d${index}` }));
		expect(planProblem(plan(many), agents)).toMatch(/at most 6/);
	});
});

describe("launchSwarm", () => {
	it("starts a swarm made by hand without a kind: one workspace and one titled session per worker", async () => {
		const createWorkspace = vi.fn((input) => ({ ...input, id: "swarm-1", createdAt: "now" }));
		const start = vi.fn(async (input: { title: string }) => `run-${input.title}`);
		const project = { projectName: "Demo", projectPath: "/w/demo" } as never;
		const workers = [
			{ name: "Impl", scope: "src" },
			{ name: "Verify", scope: "tests" },
		];

		const result = await launchSwarm(
			{ createWorkspace, start },
			{ project, operation: "Op", objective: "Goal", agentId: "claude", workers },
		);

		expect(createWorkspace).toHaveBeenCalledWith({ name: "Op", projectPath: "/w/demo", projectName: "Demo" });
		expect(start).toHaveBeenCalledTimes(2);
		expect(start).toHaveBeenCalledWith({
			projectPath: "/w/demo",
			kind: "agent",
			sourceId: "claude",
			workspaceId: "swarm-1",
			title: "Impl",
			instruction: workerInstruction("Op", "Goal", workers[0]),
		});
		expect(result.workers.map((worker) => worker.runId)).toEqual(["run-Impl", "run-Verify"]);
	});

	it("keeps the shared-folder contract in every instruction", () => {
		expect(workerInstruction("Op", "Goal", { name: "Impl", scope: "src" })).toContain(
			"never reset, checkout, stash, delete, or overwrite another worker's work",
		);
	});
});

describe("one validation and one launch for the modal and the server", () => {
	const read = (path: string) => readFileSync(path, "utf8");

	it("has the modal and the monitor grid use the shared plan module", () => {
		const modal = read("src/features/agents/components/monitor/SwarmLaunchModal.tsx");
		const grid = read("src/features/agents/components/AgentMonitorGrid.tsx");
		expect(modal).toContain("lib/swarm/swarm-plan");
		expect(modal).not.toMatch(/function (normalizedScope|scopesOverlap)/);
		expect(grid).toContain("launchSwarm(");
		expect(grid).not.toContain("Shared-folder contract");
	});

	it("has the server tools use the same functions", () => {
		const tools = read("src/features/agents/lib/swarm/swarm-tools.ts");
		expect(tools).toContain("launchSwarm(");
		expect(tools).toContain("planProblem(");
	});
});
