// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { Terminal } from "@xterm/xterm";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { useAgentTerminals } from "@/features/agents/hooks/agent-terminals";
import { loadWallLayout, saveWallLayout } from "@/features/agents/hooks/monitor-session-registry";
import { restartAgentSession } from "@/features/agents/hooks/restart-agent-session";
import { AgentsPage } from "@/features/agents/pages/AgentsPage";
import { XTermPanel } from "@/features/workspace/components/XTermPanel";
import { rebindRun, stopTerminalPool } from "@/shared/terminal";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

vi.mock("@/features/agents/components/swarm/SwarmAccess", () => ({ SwarmAccess: () => null }));
vi.mock("@/features/agents/hooks/use-agent-usage", () => ({ useAgentUsage: () => ({}) }));

const noop = () => {};
const project = {
	id: "sample",
	projectName: "Demo",
	projectPath: "/example",
	stack: "react-vite",
	lastSyncedAt: "2026-01-01T00:00:00Z",
} as SyncedWorkspaceProject;
const sessions = ["one", "two"].map((runId) => ({
	...project,
	runId,
	scriptName: "Codex",
	isAgent: true,
	waiting: false,
}));
type Data = { runId: string; data: string; seq: number };
type Snapshot = { data: string; seq: number };
function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}
const listSessions = vi.fn(async () => sessions);
const backlog = vi.fn(async (id: string) => ({ data: "HISTORY " + id + "\r\n", seq: 1 }));
const killed = new Set<(event: { runId: string }) => void>();
const stopScript = vi.fn(async (runId: string) => {
	for (const fn of killed) fn({ runId });
});
const input = vi.fn();
const listeners = new Set<(event: Data) => void>();
function output(runId: string, data: string, seq = 2) {
	for (const fn of listeners) fn({ runId, data: data + "\r\n", seq });
}

// Provide measurements missing from jsdom. Terminal.open, its parser, both
// hooks, the pool and the workspace filters all run their production code.
beforeEach(() => {
	localStorage.setItem("lazify-tour-agents-monitor", "seen");
	vi.stubGlobal("matchMedia", () => ({
		matches: false,
		addListener: noop,
		removeListener: noop,
		addEventListener: noop,
		removeEventListener: noop,
	}));
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
			unobserve() {}
		},
	);
	vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(640);
	vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(320);
	vi.stubGlobal("lazify", {
		listSessions,
		getWorkingChanges: async () => [],
		importProjectIndexFromDirectory: vi.fn(async () => ({ tree: [] })),
		listAgents: async () => [{ id: "codex", label: "Codex", available: true }],
		listScripts: async () => ({}),
		agentRunAccount: async () => "default",
		listAgentSessions: async () => [],
		listAgentAccounts: async () => ({ accounts: [], activeId: "default" }),
		getProjectGitStatus: async () => null,
		autopilotSettings: async () => ({ enabled: false, excludedProjects: [] }),
		onScriptStatus: () => noop,
		onAgentAttention: () => noop,
		onAgentActivity: () => noop,
		onPtyData: (fn: (event: Data) => void) => {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		onSessionKilled: (fn: (event: { runId: string }) => void) => {
			killed.add(fn);
			return () => killed.delete(fn);
		},
		ptyBacklog: backlog,
		ptyResize: vi.fn(),
		ptyWrite: input,
		stopScript,
		openAgentTerminal: vi.fn(async () => ({ runId: "new" })),
	});
});
afterEach(() => {
	cleanup();
	stopTerminalPool();
	killed.clear();
	listeners.clear();
	localStorage.clear();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

function trackTerminals() {
	const opened: Terminal[] = [];
	const open = Terminal.prototype.open;
	vi.spyOn(Terminal.prototype, "open").mockImplementation(function (this: Terminal, parent: HTMLElement) {
		open.call(this, parent);
		opened.push(this);
	});
	return opened;
}

function text(term: Terminal) {
	const buffer = term.buffer.active;
	return Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true))
		.join("\n")
		.trim();
}

it("keeps late tab hydration out of the monitor and rebinds a filtered-out worker in place", async () => {
	const store = createStore();
	const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
	const late = deferred<typeof sessions>();
	listSessions.mockReturnValueOnce(late.promise);
	// Hydration is once per renderer. Start it separately so its timing does
	// not depend on the order of the page's effects or monitor refreshes.
	const tabs = renderHook(() => useAgentTerminals(project.projectPath), { wrapper });
	expect(listSessions).toHaveBeenCalledTimes(1);
	saveWallLayout({
		monitorMode: true,
		columns: 2,
		activeRunId: "one",
		workspaces: {
			build: { ...project, id: "build", name: "Build", createdAt: project.lastSyncedAt },
			team: { ...project, id: "team", name: "Review", createdAt: project.lastSyncedAt },
		},
		refs: {
			one: { runId: "one", order: 0, size: "default", workspaceId: "team", title: "Worker" },
			two: { runId: "two", workspaceId: "build", order: 1, size: "default" },
		},
	});
	const opened = trackTerminals();
	render(
		<MemoryRouter>
			<AgentsPage
				projects={[project]}
				activeProjectPath={project.projectPath}
				onActiveProjectChange={noop}
				onSyncProject={async () => null}
				onReorderProjects={noop}
			/>
		</MemoryRouter>,
		{ wrapper },
	);
	const renderer = (id: string) => document.querySelector(`[data-panel-run-id="${id}"] .xterm`);
	await waitFor(() => expect(opened).toHaveLength(2));
	const worker = opened.find((t) => t.element === renderer("one"))!;
	const second = renderer("two");
	expect(second).toBeTruthy();
	await waitFor(() => expect(text(worker)).toBe("HISTORY one"));
	expect(tabs.result.current.terminals).toHaveLength(0);
	await act(async () => late.resolve(sessions));
	await waitFor(() => expect(tabs.result.current.terminals.map((t) => t.runId)).toEqual(["one", "two"]));
	expect(renderer("one")).toBe(worker.element);
	expect(renderer("two")).toBe(second);
	fireEvent.click(screen.getByRole("button", { name: "Demo" }));
	fireEvent.click(screen.getByRole("button", { name: "Review" }));
	expect(renderer("two")).toBeNull();
	expect(second?.isConnected).toBe(false);
	fireEvent.click(screen.getByRole("button", { name: "Build" }));
	expect(renderer("two")).toBe(second);
	expect(backlog).toHaveBeenCalledTimes(2);
	expect(opened).toHaveLength(2);
	expect(input).not.toHaveBeenCalled();
	expect(stopScript).not.toHaveBeenCalled();
	expect(globalThis.lazify.openAgentTerminal).not.toHaveBeenCalled();
	expect(globalThis.lazify.importProjectIndexFromDirectory).not.toHaveBeenCalled();
	await act(async () => {
		expect(
			await restartAgentSession({ runId: "one", sourceId: "codex", kind: "agent", projectPath: project.projectPath }),
		).toBe("new");
	});
	expect(tabs.result.current.terminals.map((t) => t.runId)).toEqual(["new", "two"]);
	expect(loadWallLayout().refs.new).toMatchObject({ title: "Worker", workspaceId: "team" });
	expect(renderer("one")).toBeNull();
	expect(worker.element?.isConnected).toBe(false);
	output("one", "STALE");
	output("new", "LIVE");
	await waitFor(() => expect(text(worker)).toBe("HISTORY one\nHISTORY new\nLIVE"));
	fireEvent.click(screen.getByRole("button", { name: "All activity" }));
	expect(renderer("new")).toBe(worker.element);
	expect(renderer("two")).toBe(second);
	worker.input("x");
	expect(input).toHaveBeenCalledWith("new", "x");
	expect(stopScript).toHaveBeenCalledExactlyOnceWith("one");
	expect(opened).toHaveLength(2);
}, 20_000);

it("does not let an old backlog consume replacement output using the old sequence", async () => {
	const old = deferred<Snapshot>(),
		next = deferred<Snapshot>();
	backlog.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
	const opened = trackTerminals();
	const view = render(<XTermPanel runId="old" isActive />);
	await waitFor(() => expect(backlog).toHaveBeenCalledWith("old"));
	rebindRun("old", "new");
	view.rerender(<XTermPanel runId="new" isActive />);
	expect(backlog).toHaveBeenCalledWith("new");
	output("new", "SNAPSHOT", 1);
	output("new", "LIVE", 2);
	await act(async () => old.resolve({ data: "STALE\r\n", seq: 100 }));
	await act(async () => next.resolve({ data: "SNAPSHOT\r\n", seq: 1 }));
	output("new", "END", 3);
	const term = opened[0];
	await waitFor(() => expect(text(term)).toContain("END"));
	expect(text(term)).toBe("SNAPSHOT\nLIVE\nEND");
});

it("replays only once when rebound before first fit", async () => {
	const view = render(<XTermPanel runId="starting" isActive />);
	expect(backlog).not.toHaveBeenCalled();
	rebindRun("starting", "ready");
	view.rerender(<XTermPanel runId="ready" isActive />);
	await act(async () => {
		await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
	});
	expect(backlog).toHaveBeenCalledExactlyOnceWith("ready");
});

it("rebuilds only the evicted terminal from the retained backlog after nine detachments", async () => {
	const opened = trackTerminals();
	const panels = Array.from({ length: 9 }, (_, i) => <XTermPanel key={i} runId={"cache" + i} isActive />);
	const view = render(<>{panels}</>);
	await waitFor(() => expect(backlog).toHaveBeenCalledTimes(9));
	const cached = opened[1];
	output("cache1", "LOCAL");
	await waitFor(() => expect(text(cached)).toContain("LOCAL"));
	view.rerender(<>{panels.slice(1)}</>);
	view.rerender(<></>);
	backlog.mockResolvedValueOnce({ data: "RETAINED\r\n", seq: 50 });
	view.rerender(<>{panels}</>);
	await waitFor(() => expect(opened).toHaveLength(10));
	await waitFor(() => expect(text(opened[9])).toBe("RETAINED"));
	expect(backlog).toHaveBeenCalledTimes(10);
	expect(backlog).toHaveBeenLastCalledWith("cache0");
	expect(cached.element?.isConnected).toBe(true);
	expect(text(cached)).toContain("LOCAL");
}, 20_000);

it("flushes buffered live output if the current backlog fails", async () => {
	const opened = trackTerminals();
	const next = deferred<Snapshot>();
	backlog.mockReturnValueOnce(
		next.promise.then(() => {
			throw new Error("synthetic failure");
		}),
	);
	render(<XTermPanel runId="offline" isActive />);
	await waitFor(() => expect(backlog).toHaveBeenCalledWith("offline"));
	output("offline", "BUFFERED");
	await act(async () => next.resolve({ data: "", seq: 0 }));
	output("offline", "LIVE", 3);
	await waitFor(() => expect(text(opened[0])).toBe("BUFFERED\nLIVE"));
});
