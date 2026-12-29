// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { ChatWorkspace } from "@/features/agent-chat/components/workspace/ChatWorkspace";
import { ModeSwitch } from "@/features/agent-chat/components/workspace/ModeSwitch";
import type { ChatHost, ConversationQuery } from "@/shared/lib/agents/chat/contract";
import { sampleConversations } from "@/shared/lib/agents/chat/fixtures";

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});
function setup(conversationId: string | null = null, width = 1160, newConversation?: React.ReactNode) {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			constructor(private cb: ResizeObserverCallback) {}
			observe(target: Element) {
				this.cb([{ target, contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver);
			}
			disconnect() {}
			unobserve() {}
		},
	);
	const rows = sampleConversations.map((row) => ({ ...row })).reverse();
	const projectPath = sampleConversations[0].projectPath;
	const projects = [projectPath, rows[0].projectPath].map((path, i) => ({
		projectPath: path,
		projectName: i ? "Website" : "App",
	}));
	let notify = () => {};
	const host = {
		listConversations: vi.fn(async ({ projectPath, search, archived, cursor }: ConversationQuery) => {
			const matches = rows
				.map((r) => ({ ...r }))
				.filter((r) => r.projectPath === projectPath && r.archived === !!archived && r.title.includes(search ?? ""));
			return {
				conversations: cursor ? matches.slice(6) : matches.slice(0, 6),
				nextCursor: !cursor && matches.length > 6 ? "next" : undefined,
			};
		}),
		onConversationsChanged: (fn: () => void) => {
			notify = fn;
			return () => {};
		},
		setArchived: vi.fn(async (key, archived) => {
			rows.find((r) => r.key === key)!.archived = archived;
		}),
		renameConversation: vi.fn(async (key, title) => {
			rows.find((r) => r.key === key)!.title = title;
		}),
	} as unknown as ChatHost;
	const props = {
		projects,
		host,
		selection: { projectPath, conversationId },
		onSelectionChange: vi.fn(),
		onNewConversation: vi.fn(),
		onOpenInMonitor: vi.fn(),
		rail: <div>Inspector</div>,
		renderConversation: (row: (typeof rows)[number]) => <article>{row.id}</article>,
	};
	render(<ChatWorkspace {...props} newConversation={newConversation} />);
	return { ...props, rows, notify: () => act(() => notify()) };
}
it("pages, groups the lead first, opens terminal rows in Monitor and scopes new conversations", async () => {
	const p = setup();
	fireEvent.click(await screen.findByText("gemini"));
	expect(p.onOpenInMonitor).toHaveBeenCalledWith(sampleConversations[7]);
	expect(p.onSelectionChange).not.toHaveBeenCalled();
	fireEvent.click(screen.getByLabelText("New conversation · Website"));
	expect(p.onNewConversation).toHaveBeenCalledWith(p.projects[1].projectPath);
	expect(
		screen
			.getByText("Lead · Claude Code · Default")
			.compareDocumentPosition(screen.getByText("Worker · Codex · Work")) & 4,
	).toBe(4);
	fireEvent.click(screen.getByText("Load more"));
	fireEvent.click(await screen.findByText("Fix retry handling"));
	expect(p.onSelectionChange).toHaveBeenCalledWith({ ...p.selection, conversationId: sampleConversations[0].id });
});
it("follows a temporary selection and keeps the thread while searching", async () => {
	const p = setup("run:run-5");
	await screen.findByText("run:run-5");
	Object.assign(
		p.rows.find((r) => r.id === "run:run-5")!,
		{ previousId: "run:run-5", id: "durable" },
	);
	p.notify();
	await waitFor(() => expect(p.onSelectionChange).toHaveBeenCalledWith({ ...p.selection, conversationId: "durable" }));
	fireEvent.change(screen.getByRole("searchbox"), { target: { value: "settings" } });
	await screen.findByText("Polish the settings screen");
	expect(screen.getByText("durable")).toBeTruthy();
});
it("coalesces change events without showing loading over populated projects", async () => {
	const p = setup();
	expect(screen.getAllByText("Loading…")).toHaveLength(2);
	await screen.findByText("gemini");
	vi.useFakeTimers();
	const list = vi.mocked(p.host.listConversations);
	list.mockClear();
	list.mockImplementation(() => new Promise(() => {}));
	p.notify();
	act(() => vi.advanceTimersByTime(200));
	p.notify();
	act(() => vi.advanceTimersByTime(299));
	expect(list).not.toHaveBeenCalled();
	act(() => vi.advanceTimersByTime(1));
	expect(list).toHaveBeenCalledTimes(2);
	expect(screen.queryByText("Loading…")).toBeNull();
	expect(screen.getByText("gemini")).toBeTruthy();
});
it("counts loaded rows while closed and reads only first pages in the narrow inbox", async () => {
	const p = setup(sampleConversations[0].id, 759);
	p.rows[0].status = "failed";
	await screen.findByRole("article");
	fireEvent.click(screen.getByText("Conversations"));
	const list = vi.mocked(p.host.listConversations);
	list.mockClear();
	fireEvent.click(screen.getByRole("button", { name: "Needs you · 2", pressed: false }));
	await screen.findByRole("button", { name: "Needs you · 2", pressed: true });
	expect(list.mock.calls.map(([q]) => [q.projectPath, q.cursor])).toEqual(
		p.projects.map((project) => [project.projectPath, undefined]),
	);
	expect(screen.queryByText("Fix retry handling")).toBeNull();
	expect(screen.getByRole("article").textContent).toBe(sampleConversations[0].id);
	fireEvent.click(screen.getByText("Untitled conversation"));
	expect(p.onSelectionChange).toHaveBeenCalledWith({
		projectPath: p.projects[1].projectPath,
		conversationId: p.rows[0].id,
	});
	expect(screen.queryByRole("dialog")).toBeNull();
});
it("renames, archives and undoes with the original account key", async () => {
	const p = setup();
	const row = sampleConversations[6];
	fireEvent.click(await screen.findByLabelText("More · " + row.title));
	fireEvent.click(screen.getByText("Rename"));
	fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Revised" } });
	fireEvent.click(screen.getByText("Save"));
	fireEvent.click(await screen.findByLabelText("More · Revised"));
	fireEvent.click(screen.getByText("Archive"));
	fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
	fireEvent.click(await screen.findByText("Undo"));
	await screen.findByText("Revised");
	expect(p.host.setArchived).toHaveBeenNthCalledWith(1, row.key, true);
	expect(p.host.setArchived).toHaveBeenNthCalledWith(2, row.key, false);
});
it("switches modes", () => {
	const onModeChange = vi.fn();
	render(<ModeSwitch mode="monitor" onModeChange={onModeChange} needsYou={2} />);
	fireEvent.click(screen.getByText("Chat"));
	expect(onModeChange).toHaveBeenCalledWith("chat");
});
it("keeps the medium sidebar docked and opens tools on demand", async () => {
	setup(null, 760);
	await screen.findByText("gemini");
	expect(screen.queryByText("Inspector")).toBeNull();
	fireEvent.click(screen.getByText("Tools"));
	await screen.findByText("Inspector");
	fireEvent.click(screen.getByText("Back"));
	expect(screen.queryByText("Inspector")).toBeNull();
});
it("restores a saved conversation from archived history", async () => {
	const p = setup();
	const row = p.rows.find((r) => r.status === "failed")!;
	row.archived = true;
	await screen.findByText("gemini");
	fireEvent.click(screen.getByRole("button", { name: "Archived", pressed: false }));
	expect(screen.getByRole("button", { name: "Archived", pressed: true })).toBeTruthy();
	fireEvent.click(await screen.findByLabelText("More · " + row.title));
	fireEvent.click(screen.getByText("Restore"));
	await waitFor(() => expect(screen.queryByText(row.title)).toBeNull());
	expect(p.host.setArchived).toHaveBeenCalledWith(row.key, false);
});

it("replaces the main pane and clears the current row while composing", async () => {
	setup(sampleConversations[0].id, 1160, <h2>Compose</h2>);
	const row = await screen.findByText("Fix retry handling");
	expect(row.closest("button")?.hasAttribute("aria-current")).toBe(false);
	expect(screen.queryByRole("article")).toBeNull();
	expect(screen.getByRole("heading").textContent).toBe("Compose");
});
