// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { AccountNameForm } from "@/features/agents/components/accounts/AccountNameForm";
import { AgentPickerModal } from "@/features/agents/components/agent-picker";
import { AgentMonitorGrid } from "@/features/agents/components/AgentMonitorGrid";
import { AgentMonitorSetupModal } from "@/features/agents/components/AgentMonitorSetupModal";
import { SwarmLaunchModal } from "@/features/agents/components/monitor/SwarmLaunchModal";
import { useMonitorPanels } from "@/features/agents/hooks/use-monitor-panels";
import { forgetAllRestarts } from "@/shared/terminal/session-restart";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { dismissFailure, failureNotice } from "@/shared/ui/toast/failure-toast";

vi.mock("@/shared/terminal", () => import("@/shared/terminal/session-restart"));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));
vi.mock("@/features/workspace/components/XTermPanel", () => ({ XTermPanel: () => null }));
vi.mock("@/features/agents/components/AgentStarting", () => ({ AgentStarting: () => null }));
vi.mock("@/features/agents/components/AgentThemeNotice", () => ({ AgentThemeNotice: () => null }));
vi.mock("@/features/agents/hooks/use-monitor-account", () => ({ useMonitorAccount: () => null }));

const demo = { projectName: "Demo", projectPath: "/demo" } as SyncedWorkspaceProject;
const codex = { id: "codex", label: "Codex", available: true } as never;

let live: string[] = [];
const lazify = {
	listSessions: vi.fn(async () =>
		live.map((runId) => ({ runId, scriptName: "Codex", projectName: "Demo", projectPath: "/demo" })),
	),
	listAgents: vi.fn(async () => [codex]),
	listAgentAccounts: vi.fn(async () => ({ accounts: [], activeId: "default" })),
	listAgentSessions: vi.fn(async (): Promise<unknown[]> => []),
	listScripts: vi.fn(async (): Promise<Record<string, string>> => ({})),
	importProjectIndexFromDirectory: vi.fn(async (_path: string): Promise<unknown> => ({ tree: [] })),
	onScriptStatus: () => () => {},
	onSessionKilled: () => () => {},
	stopScript: vi.fn(async (runId: string) => {
		live = live.filter((id) => id !== runId);
	}),
	openAgentTerminal: vi.fn(async () => ({ runId: "new" })),
	runScript: vi.fn(async () => ({ runId: "new" })),
};

beforeEach(() => {
	live = ["a", "b"];
	vi.stubGlobal("lazify", lazify);
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
			unobserve() {}
		},
	);
});

afterEach(() => {
	cleanup();
	forgetAllRestarts();
	dismissFailure();
	localStorage.clear();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

let monitor: ReturnType<typeof useMonitorPanels>;
function Wall() {
	monitor = useMonitorPanels();
	return (
		<AgentMonitorGrid
			projects={[demo]}
			panels={monitor.panels}
			onStart={monitor.start}
			onClear={monitor.clear}
			onSetSize={monitor.setSize}
			onRename={monitor.rename}
			onReorder={monitor.reorder}
			onTidyUp={vi.fn()}
			columns={monitor.columns}
			onColumnsChange={monitor.setColumns}
			waitingRunIds={[]}
			targetRunId={monitor.target?.runId ?? null}
			onSelectPanel={monitor.setTarget}
			rail={null}
			availableAgents={[codex]}
			onCreateAgent={vi.fn()}
			onDeleteAgent={vi.fn()}
			workspaces={monitor.workspaces}
			scope={monitor.scope}
			onSelectWorkspace={monitor.setActiveWorkspace}
			onCreateWorkspace={monitor.createWorkspace}
			onRemoveWorkspace={monitor.removeWorkspace}
		/>
	);
}
async function mountWall() {
	await act(async () => {
		render(
			<Provider>
				<Wall />
			</Provider>,
		);
	});
	await waitFor(() => expect(document.querySelectorAll("[data-panel-run-id]")).toHaveLength(live.length));
}
const closeButtons = () => screen.getAllByRole("button", { name: "Empty this panel" });

it("does not ask to close a project again after its sessions ended behind the question", async () => {
	await mountWall();
	fireEvent.click(screen.getByRole("button", { name: "Close all panels · Demo" }));
	expect(screen.getByText(/Panels open in “Demo”: 2\./)).toBeTruthy();
	live = [];
	await act(async () => {
		await monitor.clear("a");
		await monitor.clear("b");
	});
	live = ["later"];
	await act(async () => monitor.sync());
	expect(document.querySelectorAll("[data-panel-run-id]")).toHaveLength(1);
	expect(screen.queryByText(/Panels open in “Demo”/)).toBeNull();
});

it("keeps what is being typed in Rename when the wall refreshes", async () => {
	await mountWall();
	fireEvent.click(screen.getAllByRole("button", { name: /^Rename/ })[0]);
	const field = screen.getByRole("textbox") as HTMLInputElement;
	fireEvent.change(field, { target: { value: "Half typed" } });
	await act(async () => monitor.sync());
	expect(field.value).toBe("Half typed");
});

it("does not save a name on the Enter that ends an input method's composition", async () => {
	await mountWall();
	fireEvent.click(screen.getAllByRole("button", { name: /^Rename/ })[0]);
	const field = screen.getByRole("textbox") as HTMLInputElement;
	fireEvent.change(field, { target: { value: "ni" } });
	fireEvent.keyDown(field, { key: "Enter", isComposing: true });
	expect(monitor.panels[0].title).toBeUndefined();
});

it("closes only the panel that was double-clicked, not the one that slides under the pointer", async () => {
	await mountWall();
	await act(async () => void fireEvent.click(closeButtons()[0], { detail: 1 }));
	expect(document.querySelectorAll("[data-panel-run-id]")).toHaveLength(1);
	await act(async () => void fireEvent.click(closeButtons()[0], { detail: 2 }));
	expect(lazify.stopScript).toHaveBeenCalledExactlyOnceWith("a");
});

it("says so when a panel can't be closed", async () => {
	await mountWall();
	lazify.stopScript.mockRejectedValueOnce(new Error("kill timed out"));
	await act(async () => void fireEvent.click(closeButtons()[0]));
	expect(document.querySelectorAll("[data-panel-run-id]")).toHaveLength(2);
	expect(failureNotice()?.titleKey).toMatch(/couldn't close/i);
});

it("says so when a picked agent can't start", async () => {
	await mountWall();
	lazify.openAgentTerminal.mockRejectedValueOnce(new Error("spawn failed"));
	fireEvent.click(screen.getAllByRole("button", { name: "Add panel" })[0]);
	fireEvent.click(await screen.findByText("Run an AI agent"));
	await act(async () => void fireEvent.click(await screen.findByRole("button", { name: "Codex" })));
	expect(lazify.openAgentTerminal).toHaveBeenCalledTimes(1);
	expect(failureNotice()?.titleKey).toMatch(/couldn't start/i);
});

it("stops loading and says so when a project's scripts can't be read", async () => {
	lazify.listScripts.mockRejectedValueOnce(new Error("unreadable"));
	render(
		<AgentMonitorSetupModal
			open
			projects={[demo]}
			onClose={vi.fn()}
			onPickScript={vi.fn()}
			onPickAgentRoute={vi.fn()}
		/>,
	);
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: /script/i })));
	expect(screen.queryByText(/loading/i)).toBeNull();
	expect(screen.getByRole("alert").textContent).toMatch(/couldn't read/i);
});

const picker = (over: object = {}) => (
	<AgentPickerModal
		open
		agents={[codex]}
		projectPath="/demo"
		onSelect={vi.fn()}
		onClose={vi.fn()}
		onCreate={vi.fn()}
		onDelete={vi.fn()}
		{...over}
	/>
);

it("stops loading and says so when past sessions can't be read", async () => {
	lazify.listAgentSessions.mockRejectedValueOnce(new Error("unreadable"));
	await act(async () => void render(picker()));
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: /resume/i })));
	expect(screen.queryByText(/loading/i)).toBeNull();
	expect(screen.getByRole("alert").textContent).toMatch(/couldn't read/i);
});

it("keeps the form and says so when a custom agent can't be saved", async () => {
	await act(async () => void render(picker({ onCreate: vi.fn(async () => Promise.reject(new Error("disk full"))) })));
	fireEvent.click(screen.getByRole("button", { name: /custom agent/i }));
	const [name, command] = screen.getAllByRole("textbox");
	fireEvent.change(name, { target: { value: "Mine" } });
	fireEvent.change(command, { target: { value: "mine" } });
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: /^(create|add)/i })));
	expect((name as HTMLInputElement).value).toBe("Mine");
	expect(screen.getByRole("alert").textContent).toMatch(/couldn't save/i);
});

it("adds an account once when Enter is pressed twice, and says so when it can't be saved", async () => {
	let fail!: () => void;
	const onSubmit = vi.fn(() => new Promise<void>((_, reject) => (fail = () => reject(new Error("disk full")))));
	render(<AccountNameForm initial="" submitLabel="Add" otherLabels={[]} onSubmit={onSubmit} onCancel={vi.fn()} />);
	const field = screen.getByRole("textbox");
	fireEvent.change(field, { target: { value: "Work" } });
	fireEvent.submit(field.closest("form") as HTMLFormElement);
	fireEvent.submit(field.closest("form") as HTMLFormElement);
	expect(onSubmit).toHaveBeenCalledTimes(1);
	await act(async () => fail());
	expect(screen.getByRole("alert").textContent).toMatch(/couldn't save/i);
	fireEvent.submit(field.closest("form") as HTMLFormElement);
	expect(onSubmit).toHaveBeenCalledTimes(2);
});

const folders = (...names: string[]) => ({ tree: names.map((name) => ({ type: "folder", name })) });
const swarm = (over: object = {}) => (
	<SwarmLaunchModal open projects={[demo]} agents={[codex]} onClose={vi.fn()} onLaunch={vi.fn()} {...over} />
);

it("keeps the workers someone edited when the project's folders arrive late", async () => {
	let arrive!: (value: unknown) => void;
	lazify.importProjectIndexFromDirectory.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
	render(swarm());
	fireEvent.change(screen.getByDisplayValue("Implementation"), { target: { value: "Payments" } });
	await act(async () => arrive(folders("app", "spec")));
	expect(screen.getByDisplayValue("Payments")).toBeTruthy();
});

it("offers only the chosen project's folders after switching to one that can't be read", async () => {
	const other = { projectName: "Other", projectPath: "/other" } as SyncedWorkspaceProject;
	lazify.importProjectIndexFromDirectory.mockImplementation(async (path: string) => {
		if (path === "/other") throw new Error("missing");
		return folders("app", "spec");
	});
	await act(async () => void render(swarm({ projects: [demo, other] })));
	expect(screen.getByRole("button", { name: "app" })).toBeTruthy();
	fireEvent.click(screen.getByText("Demo"));
	await act(async () => void fireEvent.click(screen.getByRole("menuitemradio", { name: "Other" })));
	expect(screen.queryByRole("button", { name: "app" })).toBeNull();
	lazify.importProjectIndexFromDirectory.mockReset().mockResolvedValue({ tree: [] });
});

it("stays open and says so when the swarm can't launch", async () => {
	const onClose = vi.fn();
	const onLaunch = vi.fn(async () => Promise.reject(new Error("no space left")));
	await act(async () => void render(swarm({ onClose, onLaunch })));
	fireEvent.change(screen.getByPlaceholderText("Operation name"), { target: { value: "Build" } });
	fireEvent.change(screen.getByPlaceholderText("Shared objective"), { target: { value: "Ship" } });
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Launch swarm" })));
	expect(onClose).not.toHaveBeenCalled();
	expect(screen.getByRole("alert").textContent).toMatch(/no space left/);
});
