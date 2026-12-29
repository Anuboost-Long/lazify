// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "jotai";
import { createElement, Fragment, useState, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PageChromeContext } from "@/app/components/PageChrome";
import { AgentsPage } from "@/features/agents/pages/AgentsPage";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: "en", language: "en" },
	}),
}));

vi.mock("@/features/agents/hooks/use-agent-usage", () => ({
	useAgentUsage: () => ({ report: null, loading: false, refresh: vi.fn(), setBudget: vi.fn() }),
}));
vi.mock("@/features/agents/components/AgentStarting", () => ({ AgentStarting: () => null }));
vi.mock("@/features/agents/components/AgentThemeNotice", () => ({ AgentThemeNotice: () => null }));
vi.mock("@/features/agents/components/swarm/SwarmAccess", () => ({ SwarmAccess: () => null }));
vi.mock("@/features/agents/hooks/use-monitor-account", () => ({ useMonitorAccount: () => null }));
// Keep the real monitor, page actions and Tour portals. No terminal is attached.
vi.mock("@/features/workspace/components/XTermPanel", () => ({
	XTermPanel: () => null,
}));

const project = {
	id: "thing",
	projectName: "thing",
	projectPath: "/Users/me/thing",
	stack: "react-vite",
	lastSyncedAt: "2026-09-01T00:00:00.000Z",
} as SyncedWorkspaceProject;

// The shell supplies the header portal for Show me how.
function Shell({ children }: Readonly<{ children: ReactNode }>) {
	const [actions, setActions] = useState<HTMLElement | null>(null);

	return createElement(
		Fragment,
		null,
		createElement("div", { ref: setActions }),
		createElement(
			PageChromeContext.Provider,
			{ value: { crumb: null, actions } },
			createElement(Provider, null, children),
		),
	);
}

const tourKey = "lazify-tour-agents-monitor";
const scroll = vi.fn();
const originalScroll = Element.prototype.scrollIntoView;
let populated = false;

beforeEach(() => {
	localStorage.clear();
	populated = false;
	vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: false }));
	Element.prototype.scrollIntoView = scroll;
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	vi.stubGlobal(
		"lazify",
		new Proxy(
			{
				platform: "darwin",
				listAgentAccounts: async () => ({ accounts: [], activeId: "default" }),
				listSessions: async () =>
					populated
						? [
								{
									runId: "synthetic",
									scriptName: "build",
									projectPath: project.projectPath,
									projectName: project.projectName,
									ports: [],
									isAgent: false,
									waiting: false,
								},
							]
						: [],
			},
			{
				get: (target, name) =>
					Reflect.get(target, name) ??
					(typeof name === "string" && name.startsWith("on") ? () => () => {} : async () => []),
			},
		),
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	localStorage.clear();
	scroll.mockClear();
	if (originalScroll) Element.prototype.scrollIntoView = originalScroll;
	else Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

const renderAgents = (projects: SyncedWorkspaceProject[]) =>
	render(
		createElement(
			MemoryRouter,
			null,
			createElement(
				Shell,
				null,
				createElement(AgentsPage, {
					projects,
					onSyncProject: vi.fn().mockResolvedValue(null),
					onReorderProjects: vi.fn(),
					activeProjectPath: project.projectPath,
					onActiveProjectChange: vi.fn(),
				}),
			),
		),
	);

const button = (name: string) => screen.getByRole("button", { name });
const target = (name: string) => document.querySelector(`[data-tour="${name}"]`);
function expectStep(title: string, name: string) {
	expect(screen.getByRole("dialog", { name: title })).toBeTruthy();
	expect(target(name)).toBeTruthy();
	expect(scroll.mock.contexts.at(-1)).toBe(target(name));
}
function expectMonitorOnly() {
	expect(target("monitor-layout")).toBe(button("agents.monitor_layout"));
	expect(target("agent-view")).toBeNull();
	expect(screen.queryByRole("button", { name: /^agents\.(view_tabs|live_monitor)/ })).toBeNull();
}

describe("Agents opens directly into Live Monitor", () => {
	it("waits for a synced project before offering the monitor or consuming its tour", () => {
		const empty = renderAgents([]);
		expect(target("monitor-layout")).toBeNull();
		expect(screen.queryByRole("button", { name: "agents.show_tour" })).toBeNull();
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(localStorage.getItem(tourKey)).toBeNull();
		empty.unmount();
		renderAgents([project]);
		expectMonitorOnly();
		expectStep("agents.tour_slot_title", "monitor-slot");
	});

	it("ignores a legacy Tabs preference and switches to Chat and back with the shortcut", async () => {
		localStorage.setItem("lazify-monitor-wall", JSON.stringify({ monitorMode: false, refs: {} }));
		localStorage.setItem(tourKey, "seen");
		renderAgents([project]);
		expectMonitorOnly();
		const invitation = target("monitor-slot");
		expect(invitation?.getAttribute("aria-label")).toBe("agents.monitor_add_panel");
		await userEvent.keyboard("{Control>}{Shift>}m{/Shift}{/Control}");
		expect(target("monitor-slot")).toBeNull();
		expect(localStorage.getItem("lazify.agents-view")).toBe("chat");
		await userEvent.keyboard("{Control>}{Shift>}m{/Shift}{/Control}");
		expectMonitorOnly();
		expect(target("monitor-slot")).toBeTruthy();
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("Live Monitor tour", () => {
	it("walks the empty wall from the invitation to layout and skips unavailable tools", async () => {
		localStorage.setItem("lazify-tour-agents-tabs", "seen");
		renderAgents([project]);
		expectStep("agents.tour_slot_title", "monitor-slot");
		expect(localStorage.getItem(tourKey)).toBe("seen");
		expect(target("monitor-tools")).toBeNull();
		await userEvent.click(button("tour.next"));
		expectStep("agents.tour_layout_title", "monitor-layout");
		await userEvent.click(button("global_term.back"));
		expectStep("agents.tour_slot_title", "monitor-slot");
		await userEvent.click(button("tour.next"));
		await userEvent.click(button("tour.done"));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it.each(["Skip", "Escape"])("remembers dismissal by %s across remount and allows replay", async (how) => {
		const first = renderAgents([project]);
		expectStep("agents.tour_slot_title", "monitor-slot");
		if (how === "Escape") await userEvent.keyboard("{Escape}");
		else await userEvent.click(button("tour.skip"));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(localStorage.getItem("lazify-tour-agents-tabs")).toBeNull();
		first.unmount();
		renderAgents([project]);
		expectMonitorOnly();
		expect(screen.queryByRole("dialog")).toBeNull();
		await userEvent.click(button("agents.show_tour"));
		expectStep("agents.tour_slot_title", "monitor-slot");
	});

	it("replays layout and project tools against a populated wall without an empty-slot step", async () => {
		populated = true;
		localStorage.setItem(tourKey, "seen");
		renderAgents([project]);
		await screen.findByText("Solo");
		expectMonitorOnly();
		expect(target("monitor-slot")).toBeNull();
		expect(screen.queryByRole("dialog")).toBeNull();
		await userEvent.click(button("agents.show_tour"));
		expectStep("agents.tour_layout_title", "monitor-layout");
		await userEvent.click(button("tour.next"));
		expectStep("agents.tour_monitor_tools_title", "monitor-tools");
		expect(target("monitor-tools")?.contains(button("agents.changes — thing"))).toBe(true);
		await userEvent.click(button("tour.done"));
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
