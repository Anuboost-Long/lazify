// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { AgentMonitorGrid } from "@/features/agents/components/AgentMonitorGrid";
import { loadWallLayout, saveWallLayout } from "@/features/agents/hooks/monitor-session-registry";
import { useMonitorPanels, type MonitorPanels } from "@/features/agents/hooks/use-monitor-panels";
import { announceReplacement, beginRestart, endRestart, forgetAllRestarts } from "@/shared/terminal/session-restart";

vi.mock("@/shared/terminal", () => import("@/shared/terminal/session-restart"));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));
vi.mock("@/features/agents/components/monitor/MonitorModals", () => ({
	MonitorModals: ({ choosing, projects }: { choosing: boolean; projects: { projectPath: string }[] }) =>
		choosing ? <output data-testid="launch">{projects.map((p) => p.projectPath).join(",")}</output> : null,
}));
vi.mock("@/features/agents/components/monitor/SwarmLaunchModal", () => ({ SwarmLaunchModal: () => null }));
vi.mock("@/features/workspace/components/XTermPanel", () => ({ XTermPanel: () => null }));
vi.mock("@/features/agents/components/AgentStarting", () => ({ AgentStarting: () => null }));
vi.mock("@/features/agents/components/AgentThemeNotice", () => ({ AgentThemeNotice: () => null }));
vi.mock("@/features/agents/hooks/use-monitor-account", () => ({ useMonitorAccount: () => null }));

afterEach(() => {
	cleanup();
	forgetAllRestarts();
	vi.useRealTimers();
	localStorage.clear();
	vi.unstubAllGlobals();
});

const session = (runId: string) => ({ runId, scriptName: "Codex", projectName: "Demo", projectPath: "/demo" });
const workspace = (id: string) => ({ id, name: id, projectName: "Demo", projectPath: "/demo", createdAt: "now" });
const tab = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const visible = () =>
	Array.from(document.querySelectorAll("[data-panel-run-id]"), (node) => node.getAttribute("data-panel-run-id"));

async function mount(initial = ["a", "b", "solo"], sessionFor = session, restore = false) {
	if (!restore)
		saveWallLayout({
			refs: {
				a: { runId: "a", workspaceId: "Alpha", title: "Build", order: 0, size: "wide" },
				b: { runId: "b", workspaceId: "Beta", title: "Check", order: 1, size: "default" },
			},
			workspaces: { Alpha: workspace("Alpha"), Beta: workspace("Beta") },
			activeRunId: "a",
			activeWorkspaceId: null,
			monitorMode: true,
			columns: "auto",
		});
	let ids = initial;
	const list = vi.fn(async () => ids.map(sessionFor));
	const killed = new Set<(event: { runId: string }) => void>();
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
	const status = new Set<(event: { runId: string; status: string }) => void>();
	const actions = {
		openAgentTerminal: vi.fn(async () => {
			ids = [...ids, "new"];
			return { runId: "new" };
		}),
		stopScript: vi.fn(async (id: string) => {
			ids = ids.filter((item) => item !== id);
		}),
		runScript: vi.fn(),
		ptyWrite: vi.fn(),
	};
	vi.stubGlobal("lazify", {
		listSessions: list,
		listAgents: async () => [{ id: "codex", label: "Codex" }],
		onScriptStatus: (listener: (event: { runId: string; status: string }) => void) => {
			status.add(listener);
			return () => status.delete(listener);
		},
		onSessionKilled: (listener: (event: { runId: string }) => void) => {
			killed.add(listener);
			return () => killed.delete(listener);
		},
		...actions,
	});
	let page!: MonitorPanels;
	let bridge!: MonitorPanels;
	function Bridge() {
		bridge = useMonitorPanels();
		return null;
	}
	function Page() {
		page = useMonitorPanels();
		return (
			<AgentMonitorGrid
				projects={
					["/demo", "/unused"].map((projectPath) => ({
						id: projectPath,
						projectName: projectPath === "/demo" ? "Demo" : "Unused",
						projectPath,
						stack: "react-vite",
						lastSyncedAt: "2026-01-01T00:00:00Z",
					})) as import("@/shared/types/lazify").SyncedWorkspaceProject[]
				}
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
				<Bridge />
				<Page />
			</Provider>,
		);
	});
	return {
		actions,
		list,
		page: () => page,
		bridge: () => bridge,
		snapshot: async (...next: string[]) => {
			ids = next;
			await act(async () => page.sync());
		},
		delayPage() {
			const captured = ids.map(sessionFor);
			let release!: () => void;
			list.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						release = () => resolve(captured);
					}),
			);
			const pending = page.sync();
			return () =>
				act(async () => {
					release();
					await pending;
				});
		},
		exit: (runId: string) =>
			act(() => {
				for (const listener of status) listener({ runId, status: "done" });
			}),
		kill: (runId: string) =>
			act(() => {
				for (const listener of killed) listener({ runId });
			}),
	};
}

it("renders All activity, a project with two swarm tasks and a solo after empty startup listings", async () => {
	const wall = await mount([]);
	expect(visible()).toEqual([]);
	await wall.snapshot("a", "b", "solo");
	expect(visible()).toEqual(["a", "b", "solo"]);
	expect(screen.getAllByText("Solo")).toHaveLength(1);
	expect(screen.getByText("Swarm · Alpha")).toBeTruthy();
	expect(screen.getByText("Swarm · Beta")).toBeTruthy();
	expect(screen.queryByRole("button", { name: "Alpha" })).toBeNull();
	expect(screen.queryByRole("button", { name: "Demo / Alpha" })).toBeNull();
	tab("Demo");
	expect(visible()).toEqual(["a", "b", "solo"]);
	tab("Alpha");
	expect(visible()).toEqual(["a"]);
	tab("Beta");
	expect(visible()).toEqual(["b"]);
	tab("All activity");
	expect(visible()).toEqual(["a", "b", "solo"]);
});

it("ignores an old page listing that resolves after the bridge registers a new worker", async () => {
	const wall = await mount();
	const finish = wall.delayPage();
	await act(async () => {
		await wall
			.bridge()
			.start({ kind: "agent", sourceId: "codex", projectPath: "/demo", workspaceId: "Beta", title: "Review" });
	});
	await finish();
	expect(loadWallLayout().refs.new?.workspaceId).toBe("Beta");
	tab("Demo");
	tab("Beta");
	expect(visible()).toEqual(["b", "new"]);
	await wall.snapshot("a", "b", "solo", "new");
	expect(screen.getByText("Demo / Review")).toBeTruthy();
});

it("preserves the panel across a restart gap and rejects pre-replacement listings", async () => {
	const wall = await mount();
	tab("Demo");
	tab("Alpha");
	beginRestart("a");
	wall.kill("a");
	await wall.snapshot("b", "solo");
	expect(visible()).toEqual(["a"]);
	const finish = wall.delayPage();
	act(() => {
		endRestart("a");
		announceReplacement("a", "a2");
	});
	await finish();
	expect(visible()).toEqual(["a2"]);
	await wall.snapshot("b", "solo", "a2");
	expect(loadWallLayout().refs.a).toBeUndefined();
	expect(loadWallLayout().refs.a2).toMatchObject({ title: "Build", workspaceId: "Alpha", size: "wide", order: 0 });
	expect(screen.getByText("Demo / Build")).toBeTruthy();
});

it("honors clear, kill and confirmed departures without reviving stale panels", async () => {
	const wall = await mount();
	const finish = wall.delayPage();
	await act(async () => wall.page().clear("a"));
	wall.kill("b");
	await finish();
	expect(visible()).toEqual(["solo"]);
	expect(loadWallLayout().refs).toEqual({});
	await wall.snapshot();
	expect(visible()).toEqual([]);
});

it("prunes missing placements after discovery, including the final empty listing", async () => {
	const wall = await mount();
	await wall.snapshot("b");
	expect(visible()).toEqual(["b"]);
	expect(Object.keys(loadWallLayout().refs)).toEqual(["b"]);
	expect(loadWallLayout().activeRunId).toBeNull();
	await wall.snapshot();
	expect(visible()).toEqual([]);
	expect(loadWallLayout().refs).toEqual({});
	expect(screen.queryByRole("button", { name: "Demo" })).toBeNull();
	expect(loadWallLayout().workspaces?.Beta).toEqual(workspace("Beta"));
});

it("keeps the original placement when the replacement appears before its announcement", async () => {
	const wall = await mount();
	beginRestart("a");
	await wall.snapshot("b", "solo", "a2");
	act(() => {
		endRestart("a");
		announceReplacement("a", "a2");
	});
	expect(visible()).toEqual(["a2", "b", "solo"]);
	tab("Demo");
	tab("Alpha");
	expect(visible()).toEqual(["a2"]);
	expect(screen.getByText("Demo / Build")).toBeTruthy();
});

it("removing a workspace leaves its sessions visible as solos through the next sync", async () => {
	const wall = await mount();
	tab("Demo");
	tab("Alpha");
	tab("Remove workspace · Alpha");
	expect(visible()).toEqual(["a", "b", "solo"]);
	expect(screen.getAllByText("Solo")).toHaveLength(2);
	await wall.snapshot("a", "b", "solo");
	expect(loadWallLayout().refs.a.workspaceId).toBeUndefined();
	expect(screen.queryByRole("button", { name: "Alpha" })).toBeNull();
	tab("Demo");
	tab("Beta");
	expect(visible()).toEqual(["b"]);
});

it("does not reselect a worker cleared while its launch listing was outstanding", async () => {
	const wall = await mount();
	let release!: () => void;
	wall.list.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				release = () => resolve(["a", "b", "solo", "new"].map(session));
			}),
	);
	let launch!: Promise<string | null>;
	await act(async () => {
		launch = wall.bridge().start({ kind: "agent", sourceId: "codex", projectPath: "/demo", workspaceId: "Beta" });
	});
	expect(loadWallLayout().refs.new.workspaceId).toBe("Beta");
	await act(async () => wall.page().clear("new"));
	await act(async () => {
		release();
		await launch;
	});
	expect(loadWallLayout().refs.new).toBeUndefined();
	expect(loadWallLayout().activeRunId).toBe("a");
	expect(visible()).toEqual(["a", "b", "solo"]);
});

it("pins only the verified leader, routes follow-ups and leaves workers grouped after loss of authority", async () => {
	const { reserveLeader } = await import("@/features/agents/lib/swarm/swarm-leaders");
	const { trackSwarm, forgetRuns } = await import("@/features/agents/lib/swarm/swarm-runs");
	const wall = await mount();
	const stored = loadWallLayout();
	stored.refs.solo = { runId: "solo", order: 3, size: "default", swarmRole: "leader", title: "Build" };
	stored.workspaces!.Alpha.leaderManaged = true;
	saveWallLayout(stored);
	await wall.snapshot("a", "b", "solo");
	tab("Demo");
	tab("Alpha");
	expect(visible()).toEqual(["a"]);
	expect(screen.getByText(/Leader unavailable/)).toBeTruthy();
	const write = vi.fn();
	const sub = () => () => {};
	Object.assign(globalThis.lazify, { ptyWrite: write, ptyBacklog: async () => ({ data: "" }), onPtyData: sub });
	act(() => {
		const leader = reserveLeader("fixture-only", "codex").bind("solo", "/demo");
		trackSwarm(
			{
				workspaceId: "Alpha",
				projectPath: "/demo",
				operation: "Alpha",
				leader,
				summary: "Synthetic consolidated result",
			},
			[{ runId: "a", scope: "a", name: "Build" }],
		);
	});
	expect(visible()).toEqual(["solo", "a"]);
	expect(screen.getByText("Leader · Codex · solo")).toBeTruthy();
	expect(screen.getByText("Synthetic consolidated result")).toBeTruthy();
	fireEvent.change(screen.getByLabelText("Message leader"), { target: { value: "Summarize" } });
	await act(async () => tab("Send to leader"));
	expect(write.mock.calls).toEqual([["solo", "Summarize"]]);
	tab("Demo");
	tab("Beta");
	expect(visible()).toEqual(["b"]);
	expect(screen.queryByLabelText("Message leader")).toBeNull();
	act(() => forgetRuns());
	tab("Demo");
	tab("Alpha");
	expect(visible()).toEqual(["a"]);
	expect(screen.queryByLabelText("Message leader")).toBeNull();
	expect(screen.getByText(/Reattachment required/)).toBeTruthy();
	expect(loadWallLayout().refs.solo.workspaceId).toBeUndefined();
	expect(JSON.stringify(localStorage)).not.toContain("fixture-only");
	expect(JSON.stringify(localStorage)).not.toContain("Synthetic consolidated result");
});

it("scopes equal project names by path and restores tasks, solos and looping runs without process actions", async () => {
	const ids = ["a", "b", "solo", "loop", "other"];
	const fixture = (id: string) => ({
		...session(id),
		projectPath: id === "other" ? "/other/demo" : "/demo",
		scriptName: id === "loop" ? "watch --loop" : "Codex",
	});
	const wall = await mount(ids, fixture);
	const refs = loadWallLayout().refs;
	expect(visible()).toEqual(ids);
	tab("Demo /other/demo");
	expect(visible()).toEqual(["other"]);
	expect(wall.page().target?.runId).toBe("other");
	expect(screen.queryByRole("button", { name: "Alpha" })).toBeNull();
	tab("Demo /demo");
	expect(visible()).toEqual(ids.slice(0, 4));
	tab("Beta");
	expect(visible()).toEqual(["b"]);
	expect(wall.page().target?.runId).toBe("b");
	tab("All agents");
	expect(visible()).toEqual(ids.slice(0, 4));
	expect(loadWallLayout().refs).toEqual(refs);
	tab("New task");
	expect(screen.getAllByRole("checkbox")).toHaveLength(2);
	fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Checks" } });
	fireEvent.click(screen.getByRole("checkbox", { name: /Codex solo/ }));
	fireEvent.click(screen.getByRole("checkbox", { name: /watch --loop loop/ }));
	tab("Create task");
	expect(visible()).toEqual(["solo", "loop"]);
	expect(screen.getAllByText("Task · Checks")).toHaveLength(2);
	expect(loadWallLayout().refs.a).toEqual(refs.a);
	const saved = loadWallLayout();
	expect(saved.activeProjectPath).toBe("/demo");
	expect(saved.refs.loop.workspaceId).toBe(saved.activeWorkspaceId);
	for (const action of Object.values(wall.actions)) expect(action).not.toHaveBeenCalled();
	cleanup();
	const restored = await mount(ids, fixture, true);
	expect(visible()).toEqual(["solo", "loop"]);
	expect(screen.getByRole("button", { name: "Checks" }).getAttribute("aria-pressed")).toBe("true");
	tab("Remove workspace · Checks");
	expect(visible()).toEqual(ids.slice(0, 4));
	expect(loadWallLayout().refs.loop.workspaceId).toBeUndefined();
	tab("Alpha");
	act(() => restored.page().setTarget("other"));
	expect(visible()).toEqual(["other"]);
	expect(restored.page().target?.runId).toBe("other");
	tab("All activity");
	expect(visible()).toEqual(ids);
	for (const action of Object.values(restored.actions)) expect(action).not.toHaveBeenCalled();
});

it("restores a pre-project swarm selection and a project-only selection in fresh stores", async () => {
	saveWallLayout({
		refs: { a: { runId: "a", workspaceId: "Alpha", size: "default", order: 0 } },
		workspaces: { Alpha: workspace("Alpha") },
		activeRunId: "other",
		activeWorkspaceId: "Alpha",
		monitorMode: true,
		columns: "auto",
	});
	const fixture = (id: string) =>
		id === "other" ? { ...session(id), projectName: "Elsewhere", projectPath: "/else" } : session(id);
	const ids = ["a", "solo", "other"];
	const wall = await mount(ids, fixture, true);
	expect(visible()).toEqual(["a"]);
	expect(wall.page().target?.runId).toBe("a");
	expect(screen.getByRole("button", { name: "Demo" }).getAttribute("aria-pressed")).toBe("true");
	tab("Elsewhere");
	expect(visible()).toEqual(["other"]);
	cleanup();
	const restored = await mount(ids, fixture, true);
	expect(visible()).toEqual(["other"]);
	expect(restored.page().target?.runId).toBe("other");
	tab("Demo");
	expect(visible()).toEqual(["a", "solo"]);
	for (const action of [...Object.values(wall.actions), ...Object.values(restored.actions)])
		expect(action).not.toHaveBeenCalled();
});

const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");
const split = (id: string) => (id === "other" ? { ...session(id), projectPath: "/Demo" } : session(id));

it("shows only panel paths, preserves cold selection, offers all synced launch projects and drops an emptied swarm tab", async () => {
	saveWallLayout({
		refs: { a: { runId: "a", workspaceId: "A", order: 0, size: "wide" } },
		workspaces: { A: workspace("A"), Empty: { ...workspace("Empty"), projectName: "Vacant", projectPath: "/vacant" } },
		activeWorkspaceId: "A",
		activeProjectPath: "/demo",
		activeRunId: "a",
		columns: "auto",
		monitorMode: true,
	});
	const wall = await mount([], session, true);
	await wall.snapshot();
	expect(pressed("All activity")).toBe("true");
	for (const name of ["Demo", "Unused", "Vacant"]) expect(screen.queryByRole("button", { name })).toBeNull();
	expect(loadWallLayout().activeWorkspaceId).toBe("A");
	fireEvent.click(screen.getAllByRole("button", { name: "Add panel" })[0]);
	expect(screen.getByTestId("launch").textContent).toBe("/demo,/unused");
	await wall.snapshot("a", "solo");
	expect(pressed("A")).toBe("true");
	expect(visible()).toEqual(["a"]);
	expect(screen.getByTestId("launch").textContent).toBe("/demo");
	wall.exit("a");
	wall.kill("solo");
	await wall.snapshot();
	expect(pressed("Demo")).toBe("true");
	expect(wall.page().target?.exited).toBe(true);
	expect(loadWallLayout().refs.a.workspaceId).toBe("A");
	wall.kill("a");
	expect(pressed("All activity")).toBe("true");
	expect(loadWallLayout().activeWorkspaceId).toBeNull();
	expect(loadWallLayout().activeProjectPath).toBeUndefined();
	expect(loadWallLayout().workspaces?.A).toBeUndefined();
});

it("closes a task tab when its last panel is gone", async () => {
	const task = { ...workspace("A"), kind: "task" as const };
	saveWallLayout({
		refs: { a: { runId: "a", workspaceId: "A", order: 0, size: "wide" } },
		workspaces: { A: task },
		activeWorkspaceId: "A",
		activeProjectPath: "/demo",
		activeRunId: "a",
		columns: "auto",
		monitorMode: true,
	});
	const wall = await mount([], session, true);
	await wall.snapshot("a");
	wall.kill("a");
	expect(loadWallLayout().workspaces?.A).toBeUndefined();
});

const taskLayout = (refs: Record<string, { runId: string; workspaceId: string; order: number; size: "wide" }>) => {
	saveWallLayout({
		refs,
		workspaces: { A: { ...workspace("A"), kind: "task" as const } },
		activeWorkspaceId: "A",
		activeProjectPath: "/demo",
		activeRunId: "a",
		columns: "auto",
		monitorMode: true,
	});
};

it("keeps a tab when a worker is restarting, and the task data with it", async () => {
	taskLayout({ a: { runId: "a", workspaceId: "A", order: 0, size: "wide" } });
	const wall = await mount([], session, true);
	await wall.snapshot("a");
	beginRestart("a");
	wall.kill("a");
	expect(loadWallLayout().workspaces?.A).toEqual({ ...workspace("A"), kind: "task" });
	expect(loadWallLayout().refs.a?.workspaceId).toBe("A");
	endRestart("a");
});

it("keeps a tab while another worker is still placed in it", async () => {
	taskLayout({
		a: { runId: "a", workspaceId: "A", order: 0, size: "wide" },
		restoring: { runId: "restoring", workspaceId: "A", order: 1, size: "wide" },
	});
	beginRestart("restoring");
	const wall = await mount([], session, true);
	await wall.snapshot("a");
	wall.kill("a");
	expect(loadWallLayout().workspaces?.A).toBeDefined();
	expect(loadWallLayout().refs.restoring?.workspaceId).toBe("A");
	endRestart("restoring");
});

describe("tabs that are already empty", () => {
	const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
	const emptyTabs = (createdAt: string) => {
		saveWallLayout({
			refs: { a: { runId: "a", order: 0, size: "wide" } },
			workspaces: { Stale: { ...workspace("Stale"), createdAt }, Busy: { ...workspace("Busy"), createdAt } },
			activeWorkspaceId: null,
			activeProjectPath: "/demo",
			activeRunId: null,
			columns: "auto",
			monitorMode: true,
		});
	};

	it("closes old empty tabs once a listing shows live sessions, leaving the session alone", async () => {
		emptyTabs(ago(60 * 60 * 1000));
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const wall = await mount([], session, true);
		await wall.snapshot("a");
		expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual(["Stale", "Busy"]);
		await act(async () => vi.advanceTimersByTime(31_000));
		expect(loadWallLayout().workspaces).toEqual({});
		expect(Object.keys(loadWallLayout().refs)).toEqual(["a"]);
	});

	it("keeps a tab that was just created, and everything while the listing is empty", async () => {
		emptyTabs(ago(1000));
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		const wall = await mount([], session, true);
		await wall.snapshot("a");
		await act(async () => vi.advanceTimersByTime(31_000));
		expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual(["Stale", "Busy"]);
		emptyTabs(ago(60 * 60 * 1000));
		await wall.snapshot();
		await act(async () => vi.advanceTimersByTime(31_000));
		expect(Object.keys(loadWallLayout().workspaces ?? {})).toEqual(["Stale", "Busy"]);
	});
});

it("keeps case-distinct paths separate through restart and falls back after confirmed disappearance", async () => {
	const wall = await mount(["a", "other"], split);
	tab("Demo /demo");
	tab("Alpha");
	beginRestart("a");
	wall.kill("a");
	await wall.snapshot("other");
	expect(pressed("Alpha")).toBe("true");
	act(() => {
		endRestart("a");
		announceReplacement("a", "replacement");
	});
	await wall.snapshot("replacement", "other");
	expect(visible()).toEqual(["replacement"]);
	expect(wall.page().target?.runId).toBe("replacement");
	expect(loadWallLayout().refs.replacement.workspaceId).toBe("Alpha");
	await wall.snapshot("other");
	expect(pressed("All activity")).toBe("true");
	expect(wall.page().target?.runId).toBe("other");
	expect(visible()).toEqual(["other"]);
	expect(loadWallLayout().activeProjectPath).toBeUndefined();
	expect(loadWallLayout().activeWorkspaceId).toBeNull();
	for (const action of Object.values(wall.actions)) expect(action).not.toHaveBeenCalled();
});

it("keeps a selected solo without a saved placement through the restart gap and replacement", async () => {
	const wall = await mount(["a", "solo"]);
	tab("Demo");
	act(() => wall.page().setTarget("solo"));
	expect(loadWallLayout().refs.solo).toBeUndefined();
	beginRestart("solo");
	wall.kill("solo");
	await wall.snapshot("a");
	expect(pressed("Demo")).toBe("true");
	expect(wall.page().target?.runId).toBe("solo");
	act(() => {
		endRestart("solo");
		announceReplacement("solo", "next");
	});
	expect(loadWallLayout().activeRunId).toBe("next");
	expect(wall.page().target?.runId).toBe("next");
	await wall.snapshot("a", "next");
	expect(pressed("Demo")).toBe("true");
	expect(wall.page().target?.runId).toBe("next");
});

it("drops a deleted assignment when a launch resolves and allows grouping the result", async () => {
	const wall = await mount();
	tab("Demo");
	tab("Alpha");
	const pending = wall.bridge().start({ projectPath: "/demo", kind: "agent", sourceId: "codex", workspaceId: "Alpha" });
	tab("Remove workspace · Alpha");
	await act(async () => {
		expect(await pending).toBe("new");
	});
	await wall.snapshot("a", "b", "solo", "new");
	expect(loadWallLayout().refs.new.workspaceId).toBeUndefined();
	tab("New task");
	expect(screen.getByRole("checkbox", { name: /Codex new/ })).toBeTruthy();
	expect(wall.actions.stopScript).not.toHaveBeenCalled();
	expect(wall.actions.ptyWrite).not.toHaveBeenCalled();
});

it("regroups orphan workers without losing roles or offering leaders", async () => {
	const wall = await mount();
	const layout = loadWallLayout();
	layout.refs.a.swarmRole = "worker";
	layout.refs.b.swarmRole = "leader";
	layout.refs.b.workspaceId = "gone";
	layout.workspaces!.Alpha.projectPath = "/elsewhere";
	saveWallLayout(layout);
	await wall.snapshot("a", "b", "solo");
	tab("Demo");
	expect(screen.queryByText("Swarm · Alpha")).toBeNull();
	tab("New task");
	expect(screen.queryByRole("checkbox", { name: /Check b/ })).toBeNull();
	fireEvent.click(screen.getByRole("checkbox", { name: /Build a/ }));
	fireEvent.change(screen.getByLabelText("Task name"), { target: { value: "Grouped" } });
	tab("Create task");
	expect(visible()).toEqual(["a"]);
	tab("Remove workspace · Grouped");
	await wall.snapshot("a", "b", "solo");
	tab("New task");
	expect(screen.getByRole("checkbox", { name: /Build a/ })).toBeTruthy();
	expect(loadWallLayout().refs.a.swarmRole).toBe("worker");
	expect(loadWallLayout().refs.b.swarmRole).toBe("leader");
});

it("distinguishes duplicate tasks for selection and removal even with a colliding suffix", async () => {
	const wall = await mount();
	const layout = loadWallLayout();
	layout.workspaces!.Beta.name = "Alpha";
	layout.workspaces!.third = { ...workspace("third"), name: "Alpha (1)" };
	saveWallLayout(layout);
	await wall.snapshot("a", "b", "solo");
	tab("Demo");
	tab("Alpha (2)");
	expect(visible()).toEqual(["a"]);
	tab("Alpha (3)");
	expect(visible()).toEqual(["b"]);
	tab("Remove workspace · Alpha (3)");
	expect(loadWallLayout().workspaces?.Beta).toBeUndefined();
	expect(loadWallLayout().workspaces?.Alpha).toBeTruthy();
	expect(loadWallLayout().refs.a.workspaceId).toBe("Alpha");
	expect(visible()).toEqual(["a", "b", "solo"]);
	for (const action of Object.values(wall.actions)) expect(action).not.toHaveBeenCalled();
});
