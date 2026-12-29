// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { SwarmAccess } from "@/features/agents/components/swarm/SwarmAccess";
import { useMonitorPanels, type MonitorPanel } from "@/features/agents/hooks/use-monitor-panels";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
const grant = vi.hoisted(() =>
	Object.assign(
		vi.fn(() => ({ args: [], env: { LAZIFY_SWARM_TOKEN: "fake-only" } })),
		{
			agentId: "codex",
			attach: vi.fn(),
			cancel: vi.fn(),
		},
	),
);
vi.mock("@/features/agents/lib/swarm/swarm-server", () => {
	const state = { status: "running", error: null, calls: [] };
	return {
		subscribeSwarmServer: () => () => {},
		swarmServerState: () => state,
		claudeSwarmCommand: () => "masked",
		canLead: () => true,
		leadLaunch: (agentId: string) => Object.assign(grant, { agentId }),
	};
});
vi.mock("@/shared/ui/project-picker/ProjectPickerModal", async () => {
	const { createElement } = await import("react");
	return {
		ProjectPickerModal: (props: {
			open: boolean;
			projects: SyncedWorkspaceProject[];
			onSelect: (path: string) => void;
			onClose: () => void;
		}) =>
			props.open
				? createElement(
						"div",
						null,
						props.projects.map((project) =>
							createElement(
								"button",
								{
									key: project.projectPath,
									onClick: () => {
										props.onSelect(project.projectPath);
										props.onClose();
									},
								},
								`Pick ${project.projectName}`,
							),
						),
					)
				: null,
	};
});
vi.mock("@/shared/terminal", () => ({ onRunReplaced: () => () => {}, isRestarting: () => false }));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));

beforeEach(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
});

afterEach(() => {
	cleanup();
	clearLeaders();
	vi.unstubAllGlobals();
	localStorage.clear();
});

it("requires a folder and forwards the grant only for the chosen lead", async () => {
	grant.attach.mockImplementationOnce(reserveLeader("fake-only", "codex").bind);
	const subscribe = () => () => {};
	const open = vi.fn(async (..._args: unknown[]) => ({ runId: "fake-run" }));
	vi.stubGlobal("lazify", {
		listSessions: async () => [{ runId: "fake-run", projectPath: "/demo", projectName: "Demo", scriptName: "Codex" }],
		listAgents: async () => [{ id: "codex", label: "Codex", available: true }],
		onScriptStatus: subscribe,
		onSessionKilled: subscribe,
		openAgentTerminal: open,
	});
	const projects = [{ projectPath: "/demo", projectName: "Demo" }] as SyncedWorkspaceProject[];
	let start: ReturnType<typeof useMonitorPanels>["start"];
	function Panel() {
		start = useMonitorPanels().start;
		return <SwarmAccess projects={projects} panels={[]} start={start} promote={vi.fn()} refresh={vi.fn()} />;
	}
	const view = render(<Panel />);
	fireEvent.click(view.getByText("Swarm access"));
	const launch = await view.findByRole("button", { name: "Launch Codex lead" });
	expect(launch.hasAttribute("disabled")).toBe(true);
	fireEvent.click(view.getByRole("button", { name: "Working folder" }));
	fireEvent.click(view.getByRole("button", { name: "Pick Demo" }));
	expect(open).not.toHaveBeenCalled();
	fireEvent.click(launch);
	await waitFor(() => expect(view.queryByRole("button", { name: "Working folder" })).toBeNull());
	expect(open.mock.calls[0]).toEqual(["codex", "/demo", undefined, undefined, undefined, undefined, undefined, grant]);
	await act(async () => {
		await start({ kind: "agent", sourceId: "codex", projectPath: "/demo", workspaceId: "worker" });
	});
	expect(open).toHaveBeenCalledTimes(2);
	expect(open.mock.calls[1][7]).toBeUndefined();
	expect(grant.attach).toHaveBeenCalledExactlyOnceWith("fake-run", "/demo");
	expect(grant).not.toHaveBeenCalled();
	expect(JSON.stringify(localStorage) + view.container.textContent).not.toMatch(/fake-only|LAZIFY_SWARM_TOKEN/);
});

const demoProjects = [{ projectName: "Demo", projectPath: "/demo" }] as SyncedWorkspaceProject[];

function stubAgents() {
	vi.stubGlobal("lazify", {
		listAgents: async () => [
			{ id: "codex", label: "Codex", available: true },
			{ id: "claude", label: "Claude", available: true },
		],
	});
}

it("submits a task only on explicit launch and clears the submitted draft", async () => {
	stubAgents();
	const start = vi.fn(async () => "simulated-leader");
	const view = render(
		<SwarmAccess projects={demoProjects} panels={[]} start={start} promote={vi.fn()} refresh={vi.fn()} />,
	);
	fireEvent.click(view.getByText("Swarm access"));
	const launch = await view.findByRole("button", { name: "Launch Codex lead" });
	fireEvent.click(view.getByRole("button", { name: "Working folder" }));
	fireEvent.click(view.getByRole("button", { name: "Pick Demo" }));
	fireEvent.change(view.getByLabelText(/Task/), { target: { value: "Review both scopes" } });
	expect(start).not.toHaveBeenCalled();
	fireEvent.click(launch);
	await waitFor(() => expect(view.queryByLabelText(/Task/)).toBeNull());
	expect(start).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			projectPath: "/demo",
			sourceId: "codex",
			swarmLead: grant,
			instruction: expect.stringMatching(/swarm_summary[\s\S]*Review both scopes$/),
		}),
	);
	fireEvent.click(view.getByText("Swarm access"));
	expect((view.getByLabelText(/Task/) as HTMLTextAreaElement).value).toBe("");
	expect(start).toHaveBeenCalledTimes(1);
});

it("launches the agent chosen as lead, not a fixed one", async () => {
	stubAgents();
	const start = vi.fn(async () => "simulated-leader");
	const view = render(
		<SwarmAccess projects={demoProjects} panels={[]} start={start} promote={vi.fn()} refresh={vi.fn()} />,
	);
	fireEvent.click(view.getByText("Swarm access"));
	fireEvent.click(await view.findByRole("button", { name: "Claude" }));
	fireEvent.click(view.getByRole("button", { name: "Working folder" }));
	fireEvent.click(view.getByRole("button", { name: "Pick Demo" }));
	fireEvent.click(view.getByRole("button", { name: "Launch Claude lead" }));
	await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
	expect(start).toHaveBeenCalledWith(
		expect.objectContaining({
			sourceId: "claude",
			title: "Claude swarm lead",
			swarmLead: expect.objectContaining({ agentId: "claude" }),
		}),
	);
});

it.each([
	["an empty task box", "", /swarm_start/],
	[
		"a typed task",
		"  Review both scopes  ",
		/^Lead this task using Lazify swarm tools in \/demo\..*swarm_summary.*\n\nReview both scopes$/s,
	],
])("promotes an open session with %s and still tells it what to do", async (_label, task, instruction) => {
	stubAgents();
	const promote = vi.fn(async () => "new-run");
	const panel = {
		runId: "live-run",
		kind: "agent",
		sourceId: "codex",
		projectPath: "/demo",
		projectName: "Demo",
		displayName: "Open chat",
		sessionId: "s-1",
		exited: false,
	} as MonitorPanel;
	const view = render(
		<SwarmAccess projects={demoProjects} panels={[panel]} start={vi.fn()} promote={promote} refresh={vi.fn()} />,
	);
	fireEvent.click(view.getByText("Swarm access"));
	fireEvent.click(await view.findByRole("button", { name: /Open chat/ }));
	fireEvent.change(view.getByLabelText(/Task/), { target: { value: task } });
	fireEvent.click(view.getByRole("button", { name: "Make this session the lead" }));

	await waitFor(() => expect(promote).toHaveBeenCalledTimes(1));
	expect(promote).toHaveBeenCalledWith("live-run", grant, expect.stringMatching(instruction), expect.any(Function));
});
