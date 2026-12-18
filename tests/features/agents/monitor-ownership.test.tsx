// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AgentWorkspace } from "@/features/agents/components/AgentWorkspace";
import { XTermPanel } from "@/features/workspace/components/XTermPanel";
import { stopTerminalPool } from "@/shared/terminal";
import * as pool from "@/shared/terminal/terminal-pool";

vi.mock("@/features/agents/components/agent-picker", () => ({ AgentPickerModal: () => <div data-testid="picker" /> }));
vi.mock("@/features/agents/components/project-picker", () => ({ AgentProjectPicker: () => null }));
vi.mock("@/features/agents/components/AgentTabBar", () => ({ AgentTabBar: () => null }));
vi.mock("@/features/agents/components/AgentToolRail", () => ({ AgentToolRail: () => null }));
vi.mock("@/features/agents/components/AgentThemeNotice", () => ({ AgentThemeNotice: () => null }));
vi.mock("@/features/agents/components/AgentStarting", () => ({ AgentStarting: () => null }));
vi.mock("@/features/agents/components/AgentEmptyState", () => ({ AgentEmptyState: () => null }));
// jsdom has no layout. Exercise the real pool and DOM holders before first fit.
vi.mock("@xterm/xterm", () => ({ Terminal: vi.fn() }));

const runs = ["one", "two"].map((runId) => ({
	runId,
	tabId: runId,
	kind: "agent" as const,
	sourceId: "codex",
	label: "Codex",
	projectPath: "/example",
	exited: false,
}));
const noop = () => {};
const workspaceProps = {
	projects: [],
	projectPath: "/example",
	runningCounts: {},
	waitingCounts: {},
	tabCounts: {},
	onSelectProject: noop,
	onCloseProjectTabs: noop,
	onReorderProjects: noop,
	syncing: false,
	onSync: noop,
	branch: null,
	branches: [],
	repoRoot: "",
	onBranchSwitched: noop,
	activeTabId: "one",
	availableAgents: [],
	runnableScript: null,
	allScripts: {},
	onSelectScript: noop,
	isScriptRunning: false,
	waitingTabIds: [],
	onSelectTab: noop,
	onCloseTab: noop,
	onReorderTabs: noop,
	onOpenAgent: noop,
	onRun: noop,
	onCreateAgent: async () => {},
	onDeleteAgent: async () => {},
	previewOpen: false,
	previewActive: false,
	onSelectPreview: noop,
	onClosePreview: noop,
	onResolveFilePath: async () => null,
	onOpenFilePath: noop,
	railPanels: <div data-testid="rail" />,
	railTab: null,
	onToggleRail: noop,
	showDebug: false,
	changeCount: 0,
	activityUnread: 0,
	onPickPath: null,
	onOpenConsole: noop,
};

function views(showMonitor: boolean, tabsReady = true, monitorReady = true) {
	return (
		<>
			<AgentWorkspace {...workspaceProps} hidden={showMonitor} terminals={tabsReady ? runs : []} />
			{showMonitor &&
				monitorReady &&
				runs.map(({ runId }) => (
					<div key={runId} data-testid={runId}>
						<XTermPanel runId={runId} isActive />
					</div>
				))}
		</>
	);
}

beforeEach(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
	vi.stubGlobal("lazify", { onPtyData: () => noop, onSessionKilled: () => noop });
});
afterEach(() => {
	cleanup();
	stopTerminalPool();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function holders() {
	return runs.map(({ runId }) => {
		const mount = screen.getByTestId(runId).firstElementChild!;
		expect(mount.childElementCount).toBe(1);
		return mount.firstElementChild!;
	});
}

it.each(["tabs", "monitor"])("keeps both renderers with Live Monitor when %s restores first", (first) => {
	const acquire = vi.spyOn(pool, "acquire");
	const view = render(views(true, first === "tabs", first === "monitor"));
	expect(acquire).toHaveBeenCalledTimes(first === "tabs" ? 0 : runs.length);
	const original = first === "monitor" ? holders() : null;
	view.rerender(views(true));
	expect(acquire).toHaveBeenCalledTimes(runs.length);
	expect(screen.getByTestId("picker")).toBeTruthy();
	expect(screen.getByTestId("rail")).toBeTruthy();
	const visible = holders();
	expect(visible[0]).not.toBe(visible[1]);
	if (original) visible.forEach((holder, i) => expect(holder).toBe(original[i]));
});

it("returns both pooled holders after switching views and remounting", () => {
	const view = render(views(true));
	const original = holders();
	view.rerender(views(false));
	for (const holder of original) expect(view.container.contains(holder)).toBe(true);
	view.rerender(views(true));
	holders().forEach((holder, i) => expect(holder).toBe(original[i]));
	view.unmount();
	render(views(true));
	holders().forEach((holder, i) => expect(holder).toBe(original[i]));
});
