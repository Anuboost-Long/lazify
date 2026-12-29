// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { leadableSessions } from "@/features/agents/components/swarm/OpenSessionPicker";
import { saveWallLayout } from "@/features/agents/hooks/monitor-session-registry";
import { useMonitorPanels, type MonitorPanel } from "@/features/agents/hooks/use-monitor-panels";
import { clearLeaders, leaderFor, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import { forgetRuns, listSwarms, resumeSwarms, trackSwarm } from "@/features/agents/lib/swarm/swarm-runs";
import { translation } from "@/i18n/translation";
import { dismissFailure, failureNotice } from "@/shared/ui/toast/failure-toast";

vi.mock("@/features/agents/lib/swarm/swarm-server", () => ({ canLead: () => true }));
const input = vi.hoisted(() => ({ sendWorkerInput: vi.fn() }));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => input);
const terminal = vi.hoisted(() => ({
	announceReplacement: vi.fn(),
	beginRestart: vi.fn(),
	disposeRun: vi.fn(),
	endRestart: vi.fn(),
	isRestarting: () => false,
	onRunReplaced: () => () => {},
	rebindRun: vi.fn(),
}));
vi.mock("@/shared/terminal", () => terminal);
vi.mock("@/shared/terminal/terminal-pool", () => ({}));

const subscribe = () => () => {};
const session = (runId: string, projectPath = "/demo", sessionId?: string) => ({
	runId,
	projectPath,
	sessionId,
	projectName: "Demo",
	scriptName: "Claude",
	isAgent: true,
});

function stubLazify(sessions: ReturnType<typeof session>[], listingsBeforeRestartShows = 0) {
	const open = vi.fn(async (..._args: unknown[]) => ({ runId: "new-run" }));
	const stop = vi.fn(async () => {});
	let live = sessions;
	let hidden = 0;
	vi.stubGlobal("lazify", {
		listSessions: async () => (hidden-- > 0 ? [] : live),
		listAgents: async () => [{ id: "claude", label: "Claude", available: true }],
		listAgentSessions: async () => [
			{ agentId: "claude", sessionId: "old-transcript", updatedAt: 2 },
			{ agentId: "claude", sessionId: "older-transcript", updatedAt: 1 },
		],
		agentRunAccount: async () => "default",
		stopScript: stop,
		openAgentTerminal: async (...args: unknown[]) => {
			live = [session("new-run")];
			hidden = listingsBeforeRestartShows;
			return open(...args);
		},
		onScriptStatus: subscribe,
		onSessionKilled: subscribe,
		onPtyData: subscribe,
		onAgentAttention: subscribe,
	});
	return { open, stop };
}

const wrapper = ({ children }: { children: ReactNode }) => <Provider>{children}</Provider>;

async function mount() {
	const view = renderHook(() => useMonitorPanels(), { wrapper });
	await act(async () => {
		await view.result.current.sync();
	});
	return view;
}

function grant(attach = reserveLeader("fake-only", "claude").bind) {
	return Object.assign(
		vi.fn(() => ({ args: [], env: {} })),
		{ agentId: "claude", attach: vi.fn(attach), cancel: vi.fn() },
	);
}

beforeEach(() => {
	vi.clearAllMocks();
	input.sendWorkerInput.mockResolvedValue(true);
	dismissFailure();
});
afterEach(() => {
	cleanup();
	clearLeaders();
	vi.unstubAllGlobals();
	localStorage.clear();
});

it("restarts the open session in place, resumes its conversation and binds it as the lead", async () => {
	const { open, stop } = stubLazify([session("live-run", "/demo", "old-transcript")]);
	const view = await mount();
	const lead = grant();
	let id: string | null = null;
	await act(async () => {
		id = await view.result.current.promote("live-run", lead, "Review it");
	});
	expect(id).toBe("new-run");
	expect(stop).toHaveBeenCalledWith("live-run");
	expect(open.mock.calls[0]).toEqual([
		"claude",
		"/demo",
		undefined,
		undefined,
		"old-transcript",
		undefined,
		"default",
		lead,
	]);
	expect(terminal.rebindRun).toHaveBeenCalledWith("live-run", "new-run");
	expect(lead.attach).toHaveBeenCalledExactlyOnceWith("new-run", "/demo");
});

it("leaves an unpinned session alone, whether or not it is the only one of its agent", async () => {
	const { open, stop } = stubLazify([session("live-run")]);
	const view = await mount();
	const lead = grant();
	let id: string | null = "unset";
	await act(async () => {
		id = await view.result.current.promote("live-run", lead);
	});
	expect(id).toBeNull();
	expect(stop).not.toHaveBeenCalled();
	expect(open).not.toHaveBeenCalled();
	expect(lead.cancel).toHaveBeenCalled();
	expect(leadableSessions(view.result.current.panels)).toEqual([]);
});

it("leaves unpinned twins of the same agent alone", async () => {
	const { open, stop } = stubLazify([session("live-run"), session("other-run")]);
	const view = await mount();
	const lead = grant();
	let id: string | null = "unset";
	await act(async () => {
		id = await view.result.current.promote("live-run", lead);
	});
	expect(id).toBeNull();
	expect(stop).not.toHaveBeenCalled();
	expect(open).not.toHaveBeenCalled();
	expect(lead.cancel).toHaveBeenCalled();
});

it("resumes the exact pinned conversation even with a twin running", async () => {
	const { open, stop } = stubLazify([
		session("live-run", "/demo", "older-transcript"),
		session("other-run", "/demo", "old-transcript"),
	]);
	const view = await mount();
	let id: string | null = null;
	await act(async () => {
		id = await view.result.current.promote("live-run", grant());
	});
	expect(id).toBe("new-run");
	expect(stop).toHaveBeenCalledWith("live-run");
	expect(open.mock.calls[0]?.[4]).toBe("older-transcript");
});

it("leaves a pinned session running when its transcript can't be found", async () => {
	const { open, stop } = stubLazify([session("live-run", "/demo", "not-on-disk"), session("other-run")]);
	const view = await mount();
	const lead = grant();
	let id: string | null = "unset";
	await act(async () => {
		id = await view.result.current.promote("live-run", lead);
	});
	expect(id).toBeNull();
	expect(stop).not.toHaveBeenCalled();
	expect(open).not.toHaveBeenCalled();
	expect(lead.cancel).toHaveBeenCalled();
});

it("keeps the guard when two live runs claim the same conversation", async () => {
	const { open, stop } = stubLazify([
		session("live-run", "/demo", "old-transcript"),
		session("other-run", "/demo", "old-transcript"),
	]);
	const view = await mount();
	let id: string | null = "unset";
	await act(async () => {
		id = await view.result.current.promote("live-run", grant());
	});
	expect(id).toBeNull();
	expect(stop).not.toHaveBeenCalled();
	expect(open).not.toHaveBeenCalled();
	expect(leadableSessions(view.result.current.panels)).toEqual([]);
});

it("offers pinned sessions even when twins share the agent and folder", () => {
	const panel = (runId: string, sessionId?: string) =>
		({ runId, kind: "agent", sourceId: "claude", projectPath: "/a", exited: false, sessionId }) as MonitorPanel;
	const offered = leadableSessions([panel("pinned", "s-1"), panel("unpinned-1"), panel("unpinned-2")]);
	expect(offered.map((found) => found.runId)).toEqual(["pinned"]);
});

it("offers only open agent sessions that can be told apart", () => {
	const panel = (runId: string, extra: Partial<MonitorPanel> = {}) =>
		({ runId, kind: "agent", sourceId: "claude", projectPath: "/a", exited: false, ...extra }) as MonitorPanel;
	const offered = leadableSessions([
		panel("alone", { projectPath: "/solo", sessionId: "s-alone" }),
		panel("unpinned-alone", { projectPath: "/unpinned" }),
		panel("twin-1"),
		panel("twin-2"),
		panel("worker", { projectPath: "/w", swarmRole: "worker" }),
		panel("exited", { projectPath: "/x", exited: true }),
	]);
	expect(offered.map((found) => found.runId)).toEqual(["alone"]);
});

it("leads an orphaned leader again after a reload and hands it the swarm it had", async () => {
	const { open } = stubLazify([session("live-run", "/demo", "old-transcript")]);
	forgetRuns();
	trackSwarm(
		{
			workspaceId: "task-1",
			projectPath: "/demo",
			operation: "Op",
			leader: { runId: "live-run", agentId: "claude", projectPath: "/demo" },
		},
		[{ name: "A", scope: "a", runId: "worker-a" }],
	);
	forgetRuns();
	await resumeSwarms(
		() => true,
		async () => "",
	);
	saveWallLayout({
		refs: { "live-run": { runId: "live-run", order: 0, size: "default", swarmRole: "leader" } },
		activeRunId: null,
		monitorMode: true,
		columns: "auto",
	});
	const view = await mount();
	const orphan = view.result.current.panels.find((panel) => panel.runId === "live-run");
	if (!orphan) throw new Error("orphaned leader isn't listed");
	expect(leadableSessions([orphan]).map((found) => found.runId)).toEqual(["live-run"]);
	const lead = grant();
	let id: string | null = null;
	await act(async () => {
		id = await view.result.current.promote("live-run", lead);
	});
	expect(id).toBe("new-run");
	expect(open).toHaveBeenCalledOnce();
	const successor = lead.attach.mock.results[0]?.value;
	expect(listSwarms(successor).map((report) => report?.workspaceId)).toEqual(["task-1"]);
	forgetRuns();
});

it("still refuses a session that is a worker or already leads", async () => {
	saveWallLayout({
		refs: { "live-run": { runId: "live-run", order: 0, size: "default", swarmRole: "worker" } },
		activeRunId: null,
		monitorMode: true,
		columns: "auto",
	});
	const { open } = stubLazify([session("live-run")]);
	const view = await mount();
	const lead = grant();
	await act(async () => {
		await view.result.current.promote("live-run", lead);
	});
	expect(open).not.toHaveBeenCalled();
});

it("starts an agent under the account it was given, and under none when it was given none", async () => {
	const { open } = stubLazify([]);
	const view = await mount();
	await act(async () => {
		await view.result.current.start({ projectPath: "/demo", kind: "agent", sourceId: "claude", accountId: "infinity" });
		await view.result.current.start({ projectPath: "/demo", kind: "agent", sourceId: "claude" });
	});
	expect(open.mock.calls.map((call) => call[6])).toEqual(["infinity", undefined]);
});

it("still binds the lead when the first listings after the restart don't show the new session yet", async () => {
	stubLazify([session("live-run", "/demo", "old-transcript")], 2);
	const view = await mount();
	const lead = grant();
	let id: string | null = null;
	await act(async () => {
		id = await view.result.current.promote("live-run", lead);
	});
	expect(id).toBe("new-run");
	expect(lead.attach).toHaveBeenCalledExactlyOnceWith("new-run", "/demo");
});

it.each([true, false])(
	"reports a first instruction only when it isn't delivered (delivered: %s)",
	async (delivered) => {
		stubLazify([session("live-run", "/demo", "old-transcript")]);
		input.sendWorkerInput.mockResolvedValue(delivered);
		const view = await mount();
		const lead = grant();
		let id: string | null = null;
		await act(async () => {
			id = await view.result.current.promote("live-run", lead, "Review it");
		});

		expect(id).toBe("new-run");
		expect(input.sendWorkerInput).toHaveBeenCalledExactlyOnceWith("new-run", "Review it", true, expect.any(Function));
		if (delivered) expect(failureNotice()).toBeNull();
		else
			expect(failureNotice()).toMatchObject({
				titleKey: translation.Agents.LeadNotTold,
				messageKey: translation.Agents.LeadNotToldDesc,
			});
		expect(leaderFor("new-run")).toBe(lead.attach.mock.results[0]?.value);
		expect(view.result.current.panels.find((panel) => panel.runId === "new-run")?.swarmRole).toBe("leader");
	},
);
