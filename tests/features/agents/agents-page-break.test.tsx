// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { AccountChoice } from "@/features/agents/components/agent-picker/AccountChoice";
import { SwarmActivity } from "@/features/agents/components/swarm/SwarmActivity";
import { useAgentTerminals } from "@/features/agents/hooks/agent-terminals";
import { revealRunIdAtom } from "@/features/agents/hooks/agent-terminals/terminal-store";
import { restartAgentSession } from "@/features/agents/hooks/restart-agent-session";
import { useAgentChanges } from "@/features/agents/hooks/use-agent-changes";
import { AgentsPage } from "@/features/agents/pages/AgentsPage";
import { forgetAllRestarts, isRestarting, onRunReplaced } from "@/shared/terminal/session-restart";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { dismissFailure, failureNotice } from "@/shared/ui/toast/failure-toast";

const pool = vi.hoisted(() => ({ disposeRun: vi.fn(), rebindRun: vi.fn() }));
const wall = vi.hoisted(() => ({
	target: null as { runId: string; projectPath: string } | null,
	others: [] as { runId: string; projectPath: string }[],
	sync: vi.fn(async () => undefined as void),
	setTarget: vi.fn(),
}));
vi.mock("@/shared/terminal", async () => ({ ...(await import("@/shared/terminal/session-restart")), ...pool }));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));
vi.mock("@/features/agents/hooks/use-monitor-panels", () => ({
	useMonitorPanels: () => ({ ...wall, panels: wall.target ? [wall.target, ...wall.others] : [] }),
}));
vi.mock("@/features/agents/hooks/use-agent-usage", () => ({ useAgentUsage: () => ({}) }));
vi.mock("@/features/agents/components/swarm/SwarmAccess", () => ({ SwarmAccess: () => null }));
vi.mock("@/features/agents/components/AgentWorkspace", () => ({
	AgentWorkspace: ({ railPanels }: { railPanels: ReactNode }) => railPanels,
}));
vi.mock("@/features/agent-chat/components/ChatMode", () => ({ ChatMode: () => null }));
vi.mock("@/shared/ui/Tour", () => ({ Tour: () => null, useFirstTimeTour: () => ({ touring: false }) }));
vi.mock("@/features/agents/components/AgentMonitorWall", () => ({
	AgentMonitorWall: ({ onToggleRail }: { onToggleRail: (tab: string) => void }) => (
		<button type="button" onClick={() => onToggleRail("git")}>
			git
		</button>
	),
}));
vi.mock("@/features/agents/components/AgentRailPanels", () => ({
	AgentRailPanels: (props: { railTab: string | null; projectPath: string; onSendToTerminal: unknown }) => (
		<output>{`${props.railTab} ${props.projectPath} ${props.onSendToTerminal ? "can send" : "no terminal"}`}</output>
	),
}));

const projects = ["/a", "/b"].map(
	(projectPath) => ({ id: projectPath, projectName: projectPath, projectPath }) as SyncedWorkspaceProject,
);
const file = (path: string) => ({ path, statusLabel: "M", additions: 1, deletions: 0 });
const session = { runId: "old", kind: "agent" as const, sourceId: "codex", projectPath: "/a" };
let lazify: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
	const overrides: Record<string, unknown> = {
		listAgentAccounts: vi.fn(async () => ({ accounts: [{ id: "work", label: "Work" }], activeId: "default" })),
		openAgentTerminal: vi.fn(async () => ({ runId: "new" })),
		agentRunAccount: vi.fn(async () => null),
		listScripts: vi.fn(async () => ({})),
	};
	lazify = new Proxy(overrides, {
		get: (target, name) => {
			if (typeof name !== "string") return Reflect.get(target, name);
			target[name] ??= name.startsWith("on") ? vi.fn(() => () => {}) : vi.fn(async () => []);
			return target[name];
		},
	}) as never;
	vi.stubGlobal("lazify", lazify);
	wall.target = { runId: "run-a", projectPath: "/a" };
	wall.others = [];
});
afterEach(() => {
	cleanup();
	forgetAllRestarts();
	dismissFailure();
	localStorage.clear();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

function openPage() {
	const store = createStore();
	const page = () => (
		<Provider store={store}>
			<MemoryRouter>
				<AgentsPage
					projects={projects}
					onSyncProject={vi.fn()}
					onReorderProjects={vi.fn()}
					activeProjectPath="/a"
					onActiveProjectChange={vi.fn()}
				/>
			</MemoryRouter>
		</Provider>
	);
	const view = render(page());
	return { store, refresh: () => view.rerender(page()) };
}

it("keeps an open side panel on its project when the panel it was opened for closes", async () => {
	const { refresh } = openPage();
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: "git" })));
	expect(screen.getByRole("status").textContent).toBe("git /a can send");
	wall.target = { runId: "run-b", projectPath: "/b" };
	await act(async () => refresh());
	expect(screen.getByRole("status").textContent).toBe("git /a no terminal");
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: "git" })));
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: "git" })));
	expect(screen.getByRole("status").textContent).toBe("git /b can send");
});

it("moves an open side panel to the project of the panel that is selected next", async () => {
	const runA = { runId: "run-a", projectPath: "/a" };
	const runB = { runId: "run-b", projectPath: "/b" };
	wall.others = [runB];
	const { refresh } = openPage();
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: "git" })));
	wall.target = runB;
	wall.others = [runA];
	await act(async () => refresh());
	expect(screen.getByRole("status").textContent).toBe("git /b can send");
});

it("follows the selection again after the panel it was opened for closed", async () => {
	const runB = { runId: "run-b", projectPath: "/b" };
	const runC = { runId: "run-c", projectPath: "/b" };
	const { refresh } = openPage();
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: "git" })));
	wall.target = runB;
	wall.others = [runC];
	await act(async () => refresh());
	expect(screen.getByRole("status").textContent).toBe("git /a no terminal");
	wall.target = runC;
	wall.others = [runB];
	await act(async () => refresh());
	expect(screen.getByRole("status").textContent).toBe("git /b can send");
});

it("lists a session opened outside the wall before showing it", async () => {
	const { store } = openPage();
	await act(async () => {});
	wall.sync.mockClear();
	await act(async () => store.set(revealRunIdAtom, "sent"));
	expect(wall.sync).toHaveBeenCalledTimes(1);
	expect(wall.setTarget).toHaveBeenLastCalledWith("sent");
	expect(wall.sync.mock.invocationCallOrder[0]).toBeLessThan(wall.setTarget.mock.invocationCallOrder[0]);
});

it("never shows one project's changes as another's", async () => {
	let late!: (files: unknown[]) => void;
	lazify.getWorkingChanges.mockImplementation(async (path: string) => (path === "/b" ? [] : [file("a.ts")]));
	const view = renderHook(({ path }) => useAgentChanges(path, false), { initialProps: { path: "/a" } });
	await act(async () => {});
	lazify.getWorkingChanges.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
	act(() => void view.result.current.refresh());
	view.rerender({ path: "/b" });
	await act(async () => {});
	await act(async () => late([file("secret-of-a.ts")]));
	expect(view.result.current.sessionChanges).toEqual([]);
});

it("survives a project whose changes can't be read", async () => {
	lazify.getWorkingChanges.mockRejectedValue(new Error("not a repository"));
	const view = renderHook(() => useAgentChanges("/gone", false));
	await act(async () => {});
	expect(view.result.current).toMatchObject({ sessionChanges: [], loading: false });
});

it("restarts a session once however often it is asked to", async () => {
	const answers = await Promise.all([restartAgentSession(session), restartAgentSession(session)]);
	expect(answers).toEqual(["new", null]);
	expect(lazify.stopScript).toHaveBeenCalledTimes(1);
	expect(lazify.openAgentTerminal).toHaveBeenCalledTimes(1);
});

it("leaves a session alone when it can't be stopped for a restart", async () => {
	const replaced = vi.fn();
	const off = onRunReplaced(replaced);
	lazify.listSessions.mockResolvedValue([{ runId: "old" }]);
	lazify.stopScript.mockRejectedValueOnce(new Error("kill timed out"));
	expect(await restartAgentSession(session)).toBeNull();
	off();
	expect(pool.disposeRun).not.toHaveBeenCalled();
	expect(replaced).not.toHaveBeenCalled();
	expect(isRestarting("old")).toBe(false);
});

it("takes away the tab of a session that never started", async () => {
	lazify.openAgentTerminal.mockRejectedValueOnce(new Error("spawn failed"));
	const view = renderHook(() => useAgentTerminals("/a"), { wrapper: Provider });
	await act(async () => {
		await expect(view.result.current.openTerminal("codex")).rejects.toThrow("spawn failed");
	});
	expect(view.result.current.terminals).toEqual([]);
	expect(view.result.current.activeTabId).toBeNull();
});

it("goes back to the account in use when another can't be chosen", async () => {
	render(<AccountChoice />);
	await waitFor(() => expect(lazify.listAgentAccounts).toHaveBeenCalled());
	await act(async () => {});
	lazify.setActiveAgentAccount.mockRejectedValueOnce(new Error("disk full"));
	fireEvent.click(screen.getByRole("button", { name: /^Account:/ }));
	await act(async () => void fireEvent.click(screen.getByRole("menuitemradio", { name: "Work" })));
	expect(screen.getByRole("button", { name: /^Account:/ }).textContent).toContain("Default");
	expect(failureNotice()?.titleKey).toMatch(/couldn't save/i);
});

it("lists two calls to one tool made in the same millisecond", () => {
	const complaints = vi.spyOn(console, "error").mockImplementation(() => {});
	const call = { at: 1, tool: "swarm_status", outcome: "done" };
	render(<SwarmActivity calls={[call, call] as never} />);
	expect(screen.getAllByRole("listitem")).toHaveLength(2);
	expect(complaints).not.toHaveBeenCalled();
	complaints.mockRestore();
});
