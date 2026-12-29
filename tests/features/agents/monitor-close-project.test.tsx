// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { AgentMonitorGrid } from "@/features/agents/components/AgentMonitorGrid";
import { loadWallLayout, saveWallLayout } from "@/features/agents/hooks/monitor-session-registry";
import { useMonitorPanels } from "@/features/agents/hooks/use-monitor-panels";
import { forgetAllRestarts } from "@/shared/terminal/session-restart";

vi.mock("@/shared/terminal", () => import("@/shared/terminal/session-restart"));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));
vi.mock("@/features/agents/components/monitor/MonitorModals", () => ({ MonitorModals: () => null }));
vi.mock("@/features/agents/components/monitor/SwarmLaunchModal", () => ({ SwarmLaunchModal: () => null }));
vi.mock("@/features/workspace/components/XTermPanel", () => ({ XTermPanel: () => null }));
vi.mock("@/features/agents/components/AgentStarting", () => ({ AgentStarting: () => null }));
vi.mock("@/features/agents/components/AgentThemeNotice", () => ({ AgentThemeNotice: () => null }));
vi.mock("@/features/agents/hooks/use-monitor-account", () => ({ useMonitorAccount: () => null }));
vi.mock("@/features/agents/lib/swarm/swarm-leaders", async (original) => ({
	...(await original<typeof import("@/features/agents/lib/swarm/swarm-leaders")>()),
	isHiddenAssistant: (runId: string) => runId === "assistant",
}));

afterEach(() => {
	cleanup();
	forgetAllRestarts();
	localStorage.clear();
	vi.unstubAllGlobals();
});

const PROJECT_OF: Record<string, string> = { task: "Demo", solo: "Demo", assistant: "Demo", other: "Other" };
const button = (name: string) => screen.getByRole("button", { name });
const visible = () =>
	Array.from(document.querySelectorAll("[data-panel-run-id]"), (node) => node.getAttribute("data-panel-run-id"));

async function mount(
	selected: { activeProjectPath?: string; activeWorkspaceId: string | null },
	waitingRunIds: string[] = [],
) {
	saveWallLayout({
		refs: { task: { runId: "task", workspaceId: "build", order: 0, size: "default" } },
		workspaces: { build: { id: "build", name: "Build", projectName: "Demo", projectPath: "/Demo", createdAt: "now" } },
		activeRunId: null,
		monitorMode: true,
		columns: "auto",
		...selected,
	});
	let ids = Object.keys(PROJECT_OF);
	const stopScript = vi.fn(async (runId: string) => {
		ids = ids.filter((id) => id !== runId);
	});
	vi.stubGlobal("lazify", {
		listSessions: async () =>
			ids.map((runId) => ({
				runId,
				scriptName: "Codex",
				projectName: PROJECT_OF[runId],
				projectPath: `/${PROJECT_OF[runId]}`,
			})),
		listAgents: async () => [{ id: "codex", label: "Codex" }],
		onScriptStatus: () => () => {},
		onSessionKilled: () => () => {},
		stopScript,
	});
	function Page() {
		const page = useMonitorPanels();
		return (
			<AgentMonitorGrid
				projects={[]}
				panels={page.panels}
				onStart={page.start}
				onClear={page.clear}
				onSetSize={page.setSize}
				onRename={page.rename}
				onReorder={page.reorder}
				onTidyUp={vi.fn()}
				columns={page.columns}
				onColumnsChange={page.setColumns}
				waitingRunIds={waitingRunIds}
				targetRunId={page.target?.runId ?? null}
				onSelectPanel={page.setTarget}
				rail={null}
				availableAgents={[]}
				onCreateAgent={vi.fn()}
				onDeleteAgent={vi.fn()}
				workspaces={page.workspaces}
				scope={page.scope}
				onSelectWorkspace={page.setActiveWorkspace}
				onCreateWorkspace={page.createWorkspace}
				onRemoveWorkspace={page.removeWorkspace}
			/>
		);
	}
	await act(async () => {
		render(
			<Provider>
				<Page />
			</Provider>,
		);
	});
	return stopScript;
}

it("asks first, and cancelling neither closes panels nor changes the selection", async () => {
	const stopScript = await mount({ activeProjectPath: "/Other", activeWorkspaceId: null });
	fireEvent.click(button("Close all panels · Demo"));
	expect(screen.getByText(/Panels open in “Demo”: 2\./)).toBeTruthy();
	fireEvent.click(button("Cancel"));
	expect(stopScript).not.toHaveBeenCalled();
	expect(visible()).toEqual(["other"]);
});

it.each([
	["another project is selected", { activeProjectPath: "/Other", activeWorkspaceId: null }],
	["one of its tasks is selected", { activeProjectPath: "/Demo", activeWorkspaceId: "build" }],
])("closes every panel of the project and spares the hidden assistant when %s", async (_, selected) => {
	const stopScript = await mount(selected);
	fireEvent.click(button("Close all panels · Demo"));
	await act(async () => fireEvent.click(button("Close all panels")));
	expect(stopScript.mock.calls.map(([runId]) => runId).sort()).toEqual(["solo", "task"]);
	expect(visible()).toEqual(["other"]);
	expect(screen.queryByRole("button", { name: "Demo" })).toBeNull();
	expect(loadWallLayout().activeProjectPath).not.toBe("/Demo");
	expect(loadWallLayout().workspaces?.build).toBeUndefined();
});

it("counts panels and shows one status per tab, leaving the hidden assistant out", async () => {
	await mount({ activeProjectPath: "/Demo", activeWorkspaceId: null }, ["task", "assistant"]);
	const described = (name: string) =>
		document.getElementById(button(name).getAttribute("aria-describedby") ?? "")?.textContent;
	expect(described("Demo")).toBe("2 panels · Waiting");
	expect(described("Other")).toBe("1 panel · Standing by");
	expect(described("All activity")).toBe("3 panels · Waiting");
	expect(described("All agents")).toBe("2 panels · Waiting");
	expect(described("Build")).toBe("Swarm · 1 panel · Waiting");
});
