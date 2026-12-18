// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { AgentMonitorSetupModal } from "@/features/agents/components/AgentMonitorSetupModal";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

const project = (name: string) =>
	({ projectName: name, projectPath: `/${name}`, stack: "node" }) as unknown as SyncedWorkspaceProject;
const text = (key: string, options?: Record<string, string>) => i18n.t(key, options);

beforeAll(async () => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	await i18n.changeLanguage("en");
});
afterEach(cleanup);

function open(projects: SyncedWorkspaceProject[]) {
	return render(
		<AgentMonitorSetupModal
			open
			projects={projects}
			onClose={vi.fn()}
			onPickScript={vi.fn()}
			onPickAgentRoute={vi.fn()}
		/>,
	);
}

it("goes straight to agent or command when the tab has one project", () => {
	open([project("demo")]);
	expect(screen.getByText(text(translation.Agents.MonitorSourceAgent))).toBeTruthy();
	expect(screen.getByText(text(translation.Agents.MonitorSourceScript))).toBeTruthy();
	expect(screen.queryByText(text(translation.Agents.MonitorStepProject))).toBeNull();
	expect(screen.queryByLabelText(text(translation.GlobalTerm.Back))).toBeNull();
});

it("still asks which project when there is more than one", () => {
	open([project("one"), project("two")]);
	expect(screen.getByText(text(translation.Agents.MonitorStepProject))).toBeTruthy();
	expect(screen.queryByText(text(translation.Agents.MonitorSourceAgent))).toBeNull();
});
