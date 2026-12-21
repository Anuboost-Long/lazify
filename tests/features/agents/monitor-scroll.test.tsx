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

const ids = ["a", "b", "c"];

it("keeps later rows in the focusable wall scroller with a large first panel", async () => {
	saveWallLayout({
		refs: { a: { runId: "a", order: 0, size: "large" } },
		activeRunId: "a",
		activeWorkspaceId: null,
		monitorMode: true,
		columns: "auto",
	});
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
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
				onSetDimensions={page.setDimensions}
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
	expect(document.querySelectorAll("[data-panel-run-id]").length).toBe(3);

	const first = document.querySelector<HTMLElement>('[data-panel-run-id="a"]')!;
	expect(first.style.gridRow).toContain("span 2");
	const viewport = first.closest(".overflow-y-auto")!;
	expect(viewport.classList.contains("min-h-0")).toBe(true);
	expect(viewport.classList.contains("scroll-visible")).toBe(true);
	expect(viewport.getAttribute("tabindex")).toBe("0");
	expect(viewport.querySelector('[data-panel-run-id="c"]')).toBeTruthy();
});
