// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AllowedProjects } from "@/features/agents/components/swarm/AllowedProjects";
import { risk } from "@/features/agents/lib/app-control/actions/risk";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

afterEach(cleanup);

it("asks before an agent turns on Allow without asking", () => {
	const project = { projectName: "Demo", projectPath: "/demo" } as SyncedWorkspaceProject;
	render(<AllowedProjects projects={[project]} allowed={[]} onChange={vi.fn()} />);

	expect(risk(screen.getByRole("checkbox", { name: "Allow swarms in Demo without asking" }))).toBe("write");
});
