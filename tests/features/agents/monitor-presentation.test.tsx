// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { AgentMonitorPanel } from "@/features/agents/components/AgentMonitorPanel";
import { AgentMonitorSlot } from "@/features/agents/components/AgentMonitorSlot";
import type { MonitorPanel } from "@/features/agents/hooks/use-monitor-panels";
import { IconButton } from "@/shared/ui/IconButton";

vi.mock("@/features/workspace/components/XTermPanel", () => ({ XTermPanel: () => <div data-testid="terminal" /> }));
vi.mock("@/features/agents/components/AgentStarting", () => ({ AgentStarting: () => null }));
vi.mock("@/features/agents/components/AgentThemeNotice", () => ({ AgentThemeNotice: () => null }));

const panel: MonitorPanel = {
	id: "slot",
	runId: "run",
	kind: "agent",
	sourceId: "codex",
	label: "Codex",
	title: "Checkout",
	displayName: "Checkout",
	projectName: "Store",
	projectPath: "/work/store",
	size: "default",
	exited: false,
};
function props() {
	return {
		panel,
		selected: true,
		waiting: false,
		placement: {},
		dragging: false,
		dropTarget: false,
		onSelect: vi.fn(),
		onPickSize: vi.fn(),
		onRename: vi.fn(),
		onClear: vi.fn(),
		onDragStart: vi.fn(),
		onResizeStart: vi.fn(),
	};
}
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it("shows a renamed worker's actual account and exactly one state without remounting the terminal", async () => {
	const agentRunAccount = vi.fn().mockResolvedValue("engineering");
	vi.stubGlobal("lazify", {
		agentRunAccount,
		listAgentAccounts: async () => ({ activeId: "default", accounts: [{ id: "engineering", label: "Work" }] }),
	});
	const input = props();
	const { rerender } = render(<AgentMonitorPanel {...input} workspaceName="Release" />);
	expect(await screen.findByText("Codex · Work")).toBeTruthy();
	expect(screen.getByText("Store / Checkout")).toBeTruthy();
	expect(screen.getByText("Swarm · Release")).toBeTruthy();
	expect(screen.getByRole("status").textContent).toBe("Standing by");
	rerender(<AgentMonitorPanel {...input} workspaceName="Release" busy />);
	expect(screen.getByRole("status").textContent).toBe("Working");
	rerender(<AgentMonitorPanel {...input} workspaceName="Release" />);
	const terminal = screen.getByTestId("terminal");
	rerender(<AgentMonitorPanel {...input} waiting />);
	expect(screen.getByRole("status").textContent).toBe("Waiting");
	expect(screen.getByText("Solo")).toBeTruthy();
	rerender(<AgentMonitorPanel {...input} waiting panel={{ ...panel, exited: true }} />);
	expect(screen.getByRole("status").textContent).toBe("Stopped");
	expect(screen.getByTestId("terminal")).toBe(terminal);
	expect(agentRunAccount).toHaveBeenCalledExactlyOnceWith("run");
	expect(input.onClear).not.toHaveBeenCalled();
});

it("drops a stale account when a run is replaced and skips account lookups for scripts", async () => {
	const agentRunAccount = vi.fn().mockResolvedValueOnce("default").mockResolvedValueOnce(null);
	vi.stubGlobal("lazify", { agentRunAccount });
	const input = props();
	const { rerender } = render(<AgentMonitorPanel {...input} />);
	expect(await screen.findByText("Codex · Default")).toBeTruthy();
	rerender(<AgentMonitorPanel {...input} panel={{ ...panel, runId: "new" }} />);
	expect(screen.queryByText("Codex · Default")).toBeNull();
	rerender(
		<AgentMonitorPanel {...input} panel={{ ...panel, runId: "build", kind: "script", label: "npm run build" }} />,
	);
	expect(screen.getByText("npm run build")).toBeTruthy();
	expect(agentRunAccount).toHaveBeenCalledTimes(2);
});

it("keeps both add states labelled and actionable", async () => {
	const onAdd = vi.fn();
	const { rerender } = render(<AgentMonitorSlot invite onAdd={onAdd} />);
	await userEvent.click(screen.getByRole("button", { name: "Add panel" }));
	rerender(<AgentMonitorSlot invite={false} onAdd={onAdd} />);
	await userEvent.click(screen.getByRole("button", { name: "Add panel" }));
	expect(onAdd).toHaveBeenCalledTimes(2);
});

it("names title-only icon buttons and exposes keyboard tooltips for label-only actions", async () => {
	render(
		<>
			<IconButton icon="plus" title="New item" />
			<IconButton icon="folder" aria-label="Browse project" />
		</>,
	);
	expect(screen.getByRole("button", { name: "New item" })).toBeTruthy();
	screen.getByRole("button", { name: "Browse project" }).focus();
	expect((await screen.findByRole("tooltip")).textContent).toBe("Browse project");
});

it("centers the status and actions across both header rows and keeps actions separate from drag", async () => {
	vi.stubGlobal("lazify", { agentRunAccount: async () => "default" });
	const input = props();
	const user = userEvent.setup();
	render(<AgentMonitorPanel {...input} />);
	await screen.findByText("Codex · Default");
	const actions = screen.getByRole("status").parentElement!;
	expect(actions.classList.contains("row-span-2")).toBe(true);
	expect(actions.classList.contains("items-center")).toBe(true);
	const resize = within(actions).getByRole("button", { name: /^Panel size:/ });
	const clear = screen.getByRole("button", { name: "Empty this panel" });
	expect(actions.contains(clear)).toBe(true);
	await user.click(resize);
	expect(input.onPickSize).toHaveBeenCalledExactlyOnceWith(panel.runId);
	expect(input.onClear).not.toHaveBeenCalled();
	clear.focus();
	await user.keyboard("{Enter}");
	expect(input.onClear).toHaveBeenCalledExactlyOnceWith(panel.runId);
	expect(input.onDragStart).not.toHaveBeenCalled();
	expect(input.onResizeStart).not.toHaveBeenCalled();
});
