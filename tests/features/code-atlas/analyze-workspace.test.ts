import { describe, expect, it } from "vitest";

import { analyzeWorkspace } from "@/features/code-atlas/lib/analyze-workspace";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";

const project: AtlasProject = {
	id: "project:.",
	name: "Shop",
	dir: ".",
	kind: "backend",
	language: "C#",
	framework: "ASP.NET Core",
	evidence: [],
	analysis: "none",
	analysisVersion: 8,
};

describe("analyzeWorkspace", () => {
	it("reports a failed analysis as failed, so the scan isn't saved as if it were complete", async () => {
		const result = await analyzeWorkspace([project], [{ path: "A.cs", text: "class A {}" }], [], undefined, () =>
			Promise.reject(new Error("Unable to determine script URL")),
		);
		expect(result.failed).toBe(true);
		expect(result.warnings).toEqual(["Screens and components couldn't be analyzed: Unable to determine script URL"]);
		expect(result.projects[0].analysis).toBe("none");
	});

	it("does not mark a successful analysis as failed", async () => {
		const result = await analyzeWorkspace([project], [], [], undefined, () =>
			Promise.resolve([{ nodes: [], edges: [], warnings: [], unfollowedCalls: 0 }]),
		);
		expect(result.failed).toBeUndefined();
		expect(result.projects[0].analysis).toBe("calls");
	});
});
