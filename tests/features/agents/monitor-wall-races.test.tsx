// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { loadWallLayout } from "@/features/agents/hooks/monitor-session-registry";
import { useMonitorPanels } from "@/features/agents/hooks/use-monitor-panels";
import { clearLeaders } from "@/features/agents/lib/swarm/swarm-leaders";
import { forgetAllRestarts } from "@/shared/terminal/session-restart";

vi.mock("@/shared/terminal", () => import("@/shared/terminal/session-restart"));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));

const STORAGE_KEY = "lazify-monitor-wall";

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

let live: string[] = [];
const listed = () =>
	live.map((runId) => ({ runId, scriptName: "Codex", projectName: "Demo", projectPath: "/demo", isAgent: true }));
const listSessions = vi.fn(async () => listed());
const stopScript = vi.fn(async (runId: string) => {
	live = live.filter((id) => id !== runId);
});
const openAgentTerminal = vi.fn(async (..._args: unknown[]) => {
	live = [...live, "new"];
	return { runId: "new" };
});

beforeEach(() => {
	live = ["a", "b", "c"];
	vi.stubGlobal("lazify", {
		listSessions,
		listAgents: async () => [{ id: "codex", label: "Codex", available: true }],
		onScriptStatus: () => () => {},
		onSessionKilled: () => () => {},
		stopScript,
		openAgentTerminal,
	});
});

afterEach(() => {
	cleanup();
	clearLeaders();
	forgetAllRestarts();
	localStorage.clear();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	listSessions.mockReset().mockImplementation(async () => listed());
});

async function mount() {
	const store = createStore();
	const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
	const { result } = renderHook(() => useMonitorPanels(), { wrapper });
	await waitFor(() => expect(result.current.panels).toHaveLength(live.length));
	return result;
}
const shown = (result: Awaited<ReturnType<typeof mount>>) => result.current.panels.map((panel) => panel.runId);

it("still shows a starting session when another panel is closed while the list is being read", async () => {
	const result = await mount();
	const slow = deferred<ReturnType<typeof listed>>();
	listSessions.mockReturnValueOnce(slow.promise);
	let started: Promise<string | null> | undefined;
	await act(async () => {
		started = result.current.start({ projectPath: "/demo", kind: "agent", sourceId: "codex" });
	});
	await act(async () => result.current.clear("a"));
	await act(async () => {
		slow.resolve(listed());
		expect(await started).toBe("new");
	});
	expect(shown(result)).toEqual(["b", "c", "new"]);
});

it("attaches a new lead when a second refresh overtakes the one its start is waiting for", async () => {
	const result = await mount();
	const attached = { runId: "new", agentId: "codex", projectPath: "/demo" };
	const slow = deferred<ReturnType<typeof listed>>();
	const slower = deferred<ReturnType<typeof listed>>();
	listSessions.mockReturnValueOnce(slow.promise).mockReturnValueOnce(slower.promise);
	const attach = vi.fn(() => attached);
	let started: Promise<string | null> | undefined;
	await act(async () => {
		started = result.current.start({
			projectPath: "/demo",
			kind: "agent",
			sourceId: "codex",
			swarmLead: { agentId: "codex", attach, cancel: vi.fn() } as never,
		});
	});
	await act(async () => void result.current.sync());
	await act(async () => slow.resolve(listed()));
	await act(async () => {
		slower.resolve(listed());
		expect(await started).toBe("new");
	});
	expect(attach).toHaveBeenCalledWith("new", "/demo");
});

it("keeps a starting session's name and task when the wall is reordered before it is listed", async () => {
	const result = await mount();
	let task = "";
	act(() => {
		task = result.current.createWorkspace({ name: "Build", projectPath: "/demo", projectName: "Demo" }).id;
	});
	const slow = deferred<ReturnType<typeof listed>>();
	listSessions.mockReturnValueOnce(slow.promise);
	let started: Promise<string | null> | undefined;
	await act(async () => {
		started = result.current.start({
			projectPath: "/demo",
			kind: "agent",
			sourceId: "codex",
			workspaceId: task,
			title: "Reviewer",
		});
	});
	act(() => result.current.reorder("a", "c"));
	await act(async () => {
		slow.resolve(listed());
		await started;
	});
	expect(shown(result)).toEqual(["b", "c", "a", "new"]);
	expect(result.current.panels.at(-1)).toMatchObject({ title: "Reviewer", workspaceId: task });
});

it.each([
	["renaming", (monitor: ReturnType<typeof useMonitorPanels>) => monitor.rename("c", "Mine")],
	["resizing", (monitor: ReturnType<typeof useMonitorPanels>) => monitor.setSize("c", "wide")],
])("leaves a panel Lazify had no saved place for where it is after %s it", async (_, change) => {
	const result = await mount();
	act(() => change(result.current));
	await act(async () => result.current.sync());
	expect(shown(result)).toEqual(["a", "b", "c"]);
});

it("opens the wall with a saved layout whose entries are damaged", async () => {
	localStorage.setItem(
		STORAGE_KEY,
		JSON.stringify({
			refs: {
				a: null,
				b: { runId: "b", order: "first", size: "enormous", title: 7, workspaceId: 4 },
				c: { runId: "c", order: 0, size: "wide", title: "Kept" },
			},
			workspaces: {
				broken: null,
				nameless: { id: "nameless", projectPath: "/demo" },
				good: { id: "good", name: "Good", projectPath: "/demo", projectName: "Demo", createdAt: "now" },
			},
			columns: 9,
			activeRunId: { odd: true },
			activeWorkspaceId: "broken",
			activeProjectPath: 12,
		}),
	);
	const result = await mount();
	expect(result.current.panels[0]).toMatchObject({ runId: "c", title: "Kept", size: "wide" });
	expect(result.current.panels.find((panel) => panel.runId === "b")).toMatchObject({
		size: "default",
		title: undefined,
	});
	expect(result.current.columns).toBe("auto");
	expect(result.current.workspaces.map((task) => task.id)).toEqual(["good"]);
	expect(result.current.scope.visiblePanels).toHaveLength(3);
	await act(async () => {
		expect(await result.current.start({ projectPath: "/demo", kind: "agent", sourceId: "codex" })).toBe("new");
	});
	expect(shown(result)).toContain("new");
});

it.each(["[]", '"text"', "null", "{", '{"refs":[],"workspaces":[]}'])(
	"opens the wall when the saved layout is %s",
	async (raw) => {
		localStorage.setItem(STORAGE_KEY, raw);
		const result = await mount();
		act(() => result.current.rename("a", "Named"));
		expect(loadWallLayout().refs.a.title).toBe("Named");
	},
);

it("reports a start that opened a session as started even when the list can't be read afterwards", async () => {
	const result = await mount();
	listSessions.mockRejectedValue(new Error("list failed"));
	await act(async () => {
		expect(await result.current.start({ projectPath: "/demo", kind: "agent", sourceId: "codex" })).toBe("new");
	});
	listSessions.mockReset().mockImplementation(async () => listed());
	await act(async () => result.current.sync());
	expect(shown(result)).toContain("new");
});

it("answers null instead of throwing when neither the start nor the list works", async () => {
	const result = await mount();
	openAgentTerminal.mockRejectedValueOnce(new Error("spawn failed"));
	listSessions.mockRejectedValue(new Error("list failed"));
	await act(async () => {
		expect(await result.current.start({ projectPath: "/demo", kind: "agent", sourceId: "codex" })).toBeNull();
	});
});

it("closes a panel once however often it is asked to", async () => {
	const result = await mount();
	const stopping = deferred<void>();
	stopScript.mockImplementationOnce(async (runId) => {
		await stopping.promise;
		live = live.filter((id) => id !== runId);
	});
	await act(async () => {
		const first = result.current.clear("a");
		const second = result.current.clear("a");
		stopping.resolve();
		await Promise.all([first, second]);
	});
	expect(stopScript).toHaveBeenCalledExactlyOnceWith("a");
	expect(shown(result)).toEqual(["b", "c"]);
});
