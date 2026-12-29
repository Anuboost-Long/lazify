// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChatMode } from "@/features/agent-chat/components/ChatMode";
import type { ChatSelection } from "@/features/agent-chat/components/workspace/ChatWorkspace";
import type { ChatHost, ChatSnapshot, ConversationSummary } from "@/shared/lib/agents/chat/contract";
import { sampleConversations, snapshotOf } from "@/shared/lib/agents/chat/fixtures";

const { host } = vi.hoisted(() => ({ host: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/platform/agent-chat", () => ({ chatHost: host }));

const projectPath = "/Users/me/Work/lazify";
const history: ConversationSummary = { ...sampleConversations[5], status: "unread" };
let rows: ConversationSummary[];
let changed: () => void;
let ports: { close: ReturnType<typeof vi.fn> }[];
let snapshot: ChatSnapshot;
const drafts = new Map<string, string>();

beforeEach(() => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			constructor(private readonly report: (entries: unknown[]) => void) {}
			observe() {
				this.report([{ contentRect: { width: 1200 } }]);
			}
			disconnect() {}
		},
	);
	vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1200);
	rows = [history];
	ports = [];
	drafts.clear();
	snapshot = snapshotOf("idle");
	const api: Partial<ChatHost> = {
		listConversations: vi.fn(async () => ({ conversations: rows })),
		onConversationsChanged: vi.fn((listener) => {
			changed = listener;
			return () => {};
		}),
		openConversation: vi.fn(() => {
			const port = {
				snapshot: () => snapshot,
				subscribe: () => () => {},
				loadEarlier: vi.fn(),
				send: vi.fn(async () => "accepted" as const),
				editQueued: vi.fn(),
				removeQueued: vi.fn(),
				resumeQueue: vi.fn(),
				respond: vi.fn(),
				stop: vi.fn(),
				close: vi.fn(),
			};
			ports.push(port);
			return port;
		}),
		markSeen: vi.fn(async () => {}),
		readDraft: vi.fn(async (id: string) => drafts.get(id) ?? ""),
		saveDraft: vi.fn(async (id: string, text: string) => void drafts.set(id, text)),
	};
	Object.assign(host, api);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function show(selection: ChatSelection, onSelectionChange = vi.fn()) {
	const element = (next: ChatSelection) => (
		<ChatMode
			projects={[{ projectPath, projectName: "lazify" }] as never}
			agents={[]}
			selection={next}
			onSelectionChange={onSelectionChange}
			rail={null}
			onOpenInMonitor={vi.fn()}
			onOpenFile={vi.fn()}
		/>
	);
	const view = render(element(selection));
	return { ...view, select: (next: ChatSelection) => view.rerender(element(next)), onSelectionChange };
}

const composer = () => screen.findByRole<HTMLTextAreaElement>("textbox", { name: /follow-up|ask/i });

it("opens a conversation, marks it seen, and closes its port without losing the draft", async () => {
	drafts.set(history.id, "half a thought");
	const view = show({ projectPath, conversationId: history.id });
	await waitFor(async () => expect((await composer()).value).toBe("half a thought"));
	expect(host.markSeen).toHaveBeenCalledWith(history.key);

	await userEvent.type(await composer(), " more");
	view.unmount();
	expect(ports.every((port) => port.close.mock.calls.length === 1)).toBe(true);
	expect(drafts.get(history.id)).toBe("half a thought more");
});

it("keeps the draft and follows the row when its conversation id becomes known", async () => {
	rows = [{ ...history, id: "run:r1", key: null, runId: "r1", status: "idle" }];
	const view = show({ projectPath, conversationId: "run:r1" });
	await userEvent.type(await composer(), "typed early");

	rows = [{ ...history, previousId: "run:r1", runId: "r1", status: "idle" }];
	act(() => changed());
	await waitFor(() => expect(view.onSelectionChange).toHaveBeenCalledWith({ projectPath, conversationId: history.id }));
	view.select({ projectPath, conversationId: history.id });
	expect((await composer()).value).toBe("typed early");
	view.unmount();
	expect(drafts.get(history.id)).toBe("typed early");
});

describe("answers that arrive after the user moved on", () => {
	const other: ConversationSummary = { ...sampleConversations[6], projectPath, archived: false, status: "idle" };

	it("doesn't pull the user back when a resume finishes", async () => {
		snapshot = snapshotOf("history-only", {
			capabilities: { ...snapshotOf("idle").capabilities, send: false, resume: true },
		});
		rows = [{ ...history, status: "idle" }, other];
		let resumed!: (row: ConversationSummary) => void;
		host.resumeConversation = vi.fn(() => new Promise((resolve) => (resumed = resolve)));
		const view = show({ projectPath, conversationId: history.id });
		fireEvent.click(await screen.findByText("Resume"));

		fireEvent.click(screen.getByText(other.title));
		expect(view.onSelectionChange).toHaveBeenLastCalledWith({ projectPath, conversationId: other.id });
		await act(async () => resumed(history));

		expect(view.onSelectionChange).toHaveBeenCalledTimes(1);
	});

	it("says it is loading, not unavailable, until the new conversation is listed", async () => {
		const view = show({ projectPath, conversationId: history.id });
		await composer();
		let list!: (page: { conversations: ConversationSummary[] }) => void;
		host.listConversations.mockReturnValue(new Promise((resolve) => (list = resolve)));

		view.select({ projectPath, conversationId: other.id });
		expect(screen.queryByText("Conversation unavailable")).toBeNull();
		await act(async () => list({ conversations: [history] }));
		expect(await screen.findByText("Conversation unavailable")).toBeTruthy();
	});
});
