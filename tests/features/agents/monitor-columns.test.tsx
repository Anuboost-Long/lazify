// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { AgentMonitorGrid } from "@/features/agents/components/AgentMonitorGrid";
import { saveWallLayout } from "@/features/agents/hooks/monitor-session-registry";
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

afterEach(() => {
	cleanup();
	forgetAllRestarts();
	localStorage.clear();
	vi.unstubAllGlobals();
});

it.each([
	["auto", "grid-cols-1 md:grid-cols-2 2xl:grid-cols-3"],
	[1, "grid-cols-1"],
	[2, "grid-cols-1 md:grid-cols-2"],
	[3, "grid-cols-1 md:grid-cols-3"],
] as const)("uses layout %s and respects panel sizes", async (columns, expected) => {
	const ids = ["default", "wide", "tall", "large"] as const;
	saveWallLayout({
		refs: Object.fromEntries(
			ids.map((size, order) => [size, { runId: size, order, size, dimensions: { width: 900, height: 700 } }]),
		),
		activeRunId: "default",
		activeWorkspaceId: null,
		monitorMode: true,
		columns,
	});
	vi.stubGlobal("lazify", {
		listSessions: async () =>
			ids.map((runId) => ({ runId, scriptName: "Codex", projectName: "Demo", projectPath: "/demo" })),
		listAgents: async () => [{ id: "codex", label: "Codex" }],
		onScriptStatus: () => () => {},
		onSessionKilled: () => () => {},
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
				waitingRunIds={[]}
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
	for (const size of ids) {
		const panel = document.querySelector<HTMLElement>(`[data-panel-run-id="${size}"]`)!;
		const grid = panel.parentElement!;
		expect([...grid.classList].filter((name) => name.includes("grid-cols-")).join(" ")).toBe(expected);
		expect(grid.classList.contains("auto-rows-88")).toBe(true);
		expect(grid.style.gridTemplateColumns).toBe("");
		expect(panel.classList.contains("md:col-span-2")).toBe(columns !== 1 && ["wide", "large"].includes(size));
		expect(panel.style.gridRow).toBe(columns !== 1 && ["tall", "large"].includes(size) ? "span 2" : "");
		expect(panel.querySelector(".cursor-nwse-resize")).toBeNull();
	}
});
