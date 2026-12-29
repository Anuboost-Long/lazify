// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { AgentDiffModal } from "@/features/agents/components/AgentDiffModal";
import { AgentFileModal } from "@/features/agents/components/AgentFileModal";
import { AgentMonitorPanel } from "@/features/agents/components/AgentMonitorPanel";
import { AgentMonitorWall } from "@/features/agents/components/AgentMonitorWall";
import { FormatChangesModal } from "@/features/agents/components/FormatChangesModal";
import { SendToAgentDialog } from "@/features/agents/components/send-to-agent";
import { LeaderContact } from "@/features/agents/components/swarm/LeaderContact";
import { SwarmBridge } from "@/features/agents/components/swarm/SwarmBridge";
import type { MonitorPanel } from "@/features/agents/hooks/use-monitor-panels";
import { answerApproval, pendingApprovals, requestApproval } from "@/features/agents/lib/swarm/swarm-approval";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import { forgetRuns, trackSwarm } from "@/features/agents/lib/swarm/swarm-runs";
import { dismissFailure, failureNotice } from "@/shared/ui/toast/failure-toast";

const input = vi.hoisted(() => ({ send: vi.fn(async (..._args: unknown[]) => true) }));
const mocks = vi.hoisted(() => ({ prepare: vi.fn() }));
vi.mock("@/shared/lib/agents/handoff/handoff", () => ({ prepareHandoff: mocks.prepare }));
vi.mock("@/platform/agents", async (original) => ({
	...(await original<typeof import("@/platform/agents")>()),
	agentRunAccount: async () => "work",
	openAgentTerminal: async () => ({ runId: "opened" }),
}));
vi.mock("@/shared/lib/agents/accounts-store", async (original) => ({
	...(await original<typeof import("@/shared/lib/agents/accounts-store")>()),
	listAgentAccounts: async () => ({ accounts: [{ id: "work", label: "Work" }], activeId: "work" }),
}));
vi.mock("@/shared/lib/agents/claude-usage-api", () => ({ getClaudeUtilization: async () => null }));
vi.mock("@/platform/terminal", () => ({ onPtyData: () => () => {} }));
vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => ({ sendWorkerInput: input.send }));
vi.mock("@/shared/terminal", async () => ({
	...(await import("@/shared/terminal/session-restart")),
	schemeIsStale: () => false,
}));
vi.mock("@/shared/terminal/terminal-pool", () => ({}));
vi.mock("@/features/workspace/components/XTermPanel", () => ({ XTermPanel: () => null }));
vi.mock("@/features/agents/components/AgentStarting", () => ({ AgentStarting: () => null }));
vi.mock("@/features/agents/components/AgentThemeNotice", () => ({ AgentThemeNotice: () => null }));
vi.mock("@/features/agents/hooks/use-monitor-account", () => ({ useMonitorAccount: () => null }));
vi.mock("@/shared/ui/code/diff/DiffEditorPanel", () => ({
	DiffEditorPanel: ({ content }: { content: string }) => <pre data-testid="diff">{content}</pre>,
}));
vi.mock("@/shared/ui/code/CodeSurface", () => ({
	CodeSurface: ({ content }: { content: string }) => <pre data-testid="code">{content}</pre>,
}));
vi.mock("@/shared/hooks/use-diagnostics", () => ({ useDiagnostics: () => ({ diagnostics: [] }) }));

const subscribe = () => () => {};
const lazify = {
	listSessions: async () => [],
	listAgents: async () => [],
	onScriptStatus: subscribe,
	onSessionKilled: subscribe,
	onPtyData: subscribe,
	onAgentAttention: subscribe,
	onCodeFormatted: subscribe,
	ptyBacklog: async () => ({ data: "", seq: 0 }),
	getFileDiff: vi.fn(async (..._args: unknown[]) => ""),
	readImportedProjectFile: vi.fn(async (_path: string) => ""),
	projectFormatter: async () => ({ configFile: null }),
	formatChangedFiles: vi.fn(async (..._args: unknown[]): Promise<unknown> => null),
};

beforeEach(() => {
	vi.stubGlobal("lazify", lazify);
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});
afterEach(() => {
	for (const { id } of [...pendingApprovals()]) answerApproval(id, "declined");
	cleanup();
	clearLeaders();
	dismissFailure();
	forgetRuns();
	localStorage.clear();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const message = (workerName: string) => ({
	kind: "message" as const,
	workerName,
	projectName: "Demo",
	projectPath: "/demo",
	message: `for ${workerName}`,
});

it("does not approve the next request with the second half of a double click or a held Enter", async () => {
	await act(
		async () =>
			void render(
				<Provider>
					<MemoryRouter>
						<SwarmBridge projects={[]} />
					</MemoryRouter>
				</Provider>,
			),
	);
	await act(async () => {
		void requestApproval(message("One") as never);
		void requestApproval(message("Two") as never);
	});
	const approve = () => screen.getByRole("button", { name: "Send message" });
	const first = approve();
	first.focus();
	fireEvent.click(first, { detail: 1 });
	expect(screen.getByText(/worker in Demo/)).toBeTruthy();
	expect(document.activeElement).not.toBe(approve());
	fireEvent.click(approve(), { detail: 2 });
	expect(pendingApprovals()).toHaveLength(1);
	fireEvent.click(approve(), { detail: 1 });
	expect(pendingApprovals()).toHaveLength(0);
});

it("gives a message back when the leader didn't get it", async () => {
	const leader = reserveLeader("k", "codex").bind("lead", "/demo");
	if (!leader) throw new Error("no leader");
	const workspace = { id: "s", name: "Build", projectPath: "/demo", projectName: "Demo", createdAt: "now" };
	trackSwarm({ workspaceId: "s", projectPath: "/demo", operation: "Build", leader } as never, []);
	const panel = {
		runId: "lead",
		kind: "agent",
		sourceId: "codex",
		projectPath: "/demo",
		exited: false,
		swarmRole: "leader",
		label: "Codex",
	} as MonitorPanel;
	input.send.mockResolvedValueOnce(false);
	render(<LeaderContact workspace={workspace} panel={panel} />);
	const field = screen.getByRole("textbox", { name: "Message leader" }) as HTMLInputElement;
	fireEvent.change(field, { target: { value: "Check the tests" } });
	await act(async () => void fireEvent.submit(field.closest("form") as HTMLFormElement));
	expect(field.value).toBe("Check the tests");
	expect(screen.getByRole("alert")).toBeTruthy();
	await act(async () => void fireEvent.submit(field.closest("form") as HTMLFormElement));
	expect(field.value).toBe("");
	expect(screen.queryByRole("alert")).toBeNull();
});

it("does not start dragging a panel from a dialog opened by its header", async () => {
	const onDragStart = vi.fn();
	const panel = {
		id: "a",
		runId: "a",
		kind: "agent",
		sourceId: "claude",
		sessionId: "s",
		projectPath: "/demo",
		projectName: "Demo",
		label: "Claude",
		displayName: "Claude",
		exited: false,
		size: "default",
	} as MonitorPanel;
	vi.stubGlobal("lazify", { ...lazify, agentRunAccount: async () => "default" });
	render(
		<AgentMonitorPanel
			panel={panel}
			selected={false}
			waiting={false}
			dragging={false}
			dropTarget={false}
			onSelect={vi.fn()}
			onPickSize={vi.fn()}
			onRename={vi.fn()}
			onClear={vi.fn()}
			onDragStart={onDragStart}
		/>,
	);
	const title = "Continue on another account";
	fireEvent.click(screen.getByRole("button", { name: title }));
	await act(async () => void fireEvent.click(screen.getByText(title)));
	fireEvent.pointerDown(screen.getByRole("heading", { name: title }));
	expect(onDragStart).not.toHaveBeenCalled();
	fireEvent.pointerDown(document.querySelector("[data-panel-run-id] > div") as Element);
	expect(onDragStart).toHaveBeenCalledTimes(1);
});

it("shows the session a handoff opened, so its brief has a terminal to land in", async () => {
	mocks.prepare.mockResolvedValue({ method: "brief", agentId: "claude", accountId: "default", prompt: "brief" });
	const sync = vi.fn(async () => undefined);
	const setTarget = vi.fn();
	const panel = {
		id: "a",
		runId: "a",
		kind: "agent",
		sourceId: "claude",
		sessionId: "s",
		projectPath: "/demo",
		projectName: "Demo",
		label: "Claude",
		displayName: "Claude",
		exited: false,
		size: "default",
	} as MonitorPanel;
	const monitor = {
		panels: [panel],
		workspaces: [],
		columns: "auto",
		target: panel,
		scope: { visiblePanels: [panel], leaders: new Set(), activeWorkspace: null },
		sync,
		setTarget,
	};
	render(
		<AgentMonitorWall
			projects={[]}
			monitor={monitor as never}
			waitingRunIds={[]}
			availableAgents={[]}
			onCreateAgent={vi.fn()}
			onDeleteAgent={vi.fn()}
			railTab={null}
			onToggleRail={vi.fn()}
			changeCount={0}
			activityUnread={0}
			onPickPath={null}
			onOpenConsole={vi.fn()}
		/>,
	);
	const title = "Continue on another account";
	fireEvent.click(screen.getByRole("button", { name: title }));
	fireEvent.click(screen.getByText(title));
	await waitFor(() => expect(screen.getAllByRole("combobox")[1].textContent).toBe("Default"));
	fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
	await act(async () => void fireEvent.click(await screen.findByRole("button", { name: /^confirm$/i })));
	expect(sync).toHaveBeenCalledTimes(1);
	expect(setTarget).toHaveBeenLastCalledWith("opened");
});

const sendDialog = (over: object = {}) => (
	<SendToAgentDialog
		selection={null}
		payload={{ title: "Fix", text: "fix it" }}
		projectPath="/demo"
		agents={[{ id: "codex", label: "Codex", available: true } as never]}
		onStartAgent={vi.fn(async () => null)}
		onCreateAgent={vi.fn()}
		onDeleteAgent={vi.fn()}
		onClose={vi.fn()}
		{...over}
	/>
);

it("offers a new agent when the open sessions can't be listed, and says so when it can't start", async () => {
	vi.stubGlobal("lazify", {
		...lazify,
		listSessions: async () => Promise.reject(new Error("no list")),
		listAgentAccounts: async () => ({ accounts: [], activeId: "default" }),
	});
	const onStartAgent = vi.fn(async () => Promise.reject(new Error("spawn failed")));
	await act(async () => void render(sendDialog({ onStartAgent })));
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Codex" })));
	expect(onStartAgent).toHaveBeenCalledTimes(1);
	expect(failureNotice()?.titleKey).toMatch(/couldn't start/i);
});

const diffModal = (filePath: string) => (
	<AgentDiffModal projectPath="/demo" filePath={filePath} additions={0} deletions={0} onClose={vi.fn()} />
);

it("never shows one file's diff under another file's name, and says so when a diff can't be read", async () => {
	lazify.getFileDiff.mockResolvedValueOnce("diff of one");
	const view = render(diffModal("one.ts"));
	await screen.findByText("diff of one");
	let fail!: () => void;
	lazify.getFileDiff.mockReturnValueOnce(new Promise((_, reject) => (fail = () => reject(new Error("gone")))));
	view.rerender(diffModal("two.ts"));
	expect(screen.queryByText("diff of one")).toBeNull();
	await act(async () => fail());
	expect(screen.getByRole("alert")).toBeTruthy();
});

it("never shows one file's content under another file's name", async () => {
	const file = (name: string) =>
		({ id: name, name, type: "file", relativePath: name, absolutePath: `/demo/${name}`, children: [] }) as never;
	lazify.readImportedProjectFile.mockResolvedValueOnce("content of one").mockReturnValueOnce(new Promise(() => {}));
	const view = render(<AgentFileModal file={file("one.ts")} onSendToTerminal={null} onClose={vi.fn()} />);
	await screen.findByText("content of one");
	view.rerender(<AgentFileModal file={file("two.ts")} onSendToTerminal={null} onClose={vi.fn()} />);
	expect(screen.queryByText("content of one")).toBeNull();
});

const plan = { formatted: ["src/a.ts"], failed: [], unchanged: [], configFile: null };

it("says so when formatting can't be previewed", async () => {
	lazify.formatChangedFiles.mockRejectedValueOnce(new Error("no node"));
	await act(async () => void render(<FormatChangesModal projectPath="/demo" open onClose={vi.fn()} />));
	expect(screen.getByRole("alert")).toBeTruthy();
});

it("stays open and says so when formatting fails", async () => {
	const onClose = vi.fn();
	lazify.formatChangedFiles.mockResolvedValueOnce(plan).mockRejectedValueOnce(new Error("disk full"));
	await act(async () => void render(<FormatChangesModal projectPath="/demo" open onClose={onClose} />));
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: /format 1|proceed|1 file/i })));
	expect(onClose).not.toHaveBeenCalled();
	expect(screen.getByRole("alert")).toBeTruthy();
});
