// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Conversation } from "@/features/agent-chat/components/conversation/Conversation";
import { Markdown } from "@/features/agent-chat/components/conversation/Markdown";
import type { ChatSnapshot, ConversationPort } from "@/shared/lib/agents/chat/contract";
import {
	sampleSnapshots as samples,
	sampleConversations,
	approvalItem,
	planItem,
} from "@/shared/lib/agents/chat/fixtures";

vi.mock("@/shared/hooks/use-interface-settings", () => ({ useInterfaceSettings: () => ({}) }));
afterEach(cleanup);
function setup(s: ChatSnapshot, conversation = sampleConversations[0]) {
	let update = () => {};
	const port: ConversationPort = {
		snapshot: () => s,
		subscribe: (fn) => {
			update = fn;
			return () => {};
		},
		loadEarlier: vi.fn(async () => {}),
		close: vi.fn(),
		send: vi.fn(async () => "accepted" as const),
		respond: vi.fn(async () => "answered" as const),
		editQueued: vi.fn(),
		removeQueued: vi.fn(),
		resumeQueue: vi.fn(),
		stop: vi.fn(async () => {}),
	};
	const props = {
		conversation,
		port,
		draft: "Hi",
		onDraftChange: vi.fn(),
		onOpenInMonitor: vi.fn(),
		onOpenFile: vi.fn(),
		onPickTranscript: vi.fn(),
		onResume: vi.fn(),
	};
	const view = render(<Conversation {...props} />);
	return {
		...props,
		...view,
		publish: (next: ChatSnapshot) =>
			act(() => {
				s = next;
				update();
			}),
	};
}
it.each(Object.entries(samples))("renders %s", (_, s) => {
	const { container } = setup(s);
	expect(container.querySelector("[data-agent-terminal]")).toBeTruthy();
	expect(!!screen.queryByLabelText("Ask a follow-up")).toBe(s.state !== "history-only");
});
it("ignores composition and Shift+Return then sends", async () => {
	const { port, onDraftChange } = setup(samples.empty);
	const input = screen.getByLabelText("Ask a follow-up");
	for (const flags of [{ isComposing: true }, { keyCode: 229 }, { shiftKey: true }])
		fireEvent.keyDown(input, { key: "Enter", ...flags });
	expect(port.send).not.toHaveBeenCalled();
	fireEvent.keyDown(input, { key: "Enter" });
	expect(port.send).toHaveBeenCalledWith("Hi");
	await waitFor(() => expect(onDraftChange).toHaveBeenCalledWith(""));
});
it("keeps a draft on a rejected send", async () => {
	const { port, onDraftChange } = setup(samples.empty);
	vi.mocked(port.send).mockResolvedValue("rejected");
	fireEvent.click(screen.getByText("Send"));
	await screen.findByText("Couldn’t send");
	expect(onDraftChange).not.toHaveBeenCalled();
});
it("holds dispatch and marks every terminal action", () => {
	const { container, port, onOpenInMonitor } = setup(samples.waitingInTerminal);
	const button = container.querySelector<HTMLButtonElement>("[data-agent-terminal] [data-pending] button")!;
	expect(button.dataset.agentRisk).toBe("write");
	fireEvent.click(button);
	fireEvent.click(screen.getByText("Send"));
	expect(onOpenInMonitor).toHaveBeenCalled();
	expect(port.send).not.toHaveBeenCalled();
	expect(port.respond).not.toHaveBeenCalled();
});
it("requires explicit confirmation for a wider choice", async () => {
	const { port } = setup(samples.waitingForApproval);
	fireEvent.click(screen.getByText("Allow wider access"));
	expect(port.respond).not.toHaveBeenCalled();
	fireEvent.click(screen.getByText("Confirm"));
	expect(port.respond).toHaveBeenCalledWith("req-1", { kind: "approval", choiceId: "always" });
	await screen.findByText("Answered");
});
it("blocks incomplete approvals and historic decisions", () => {
	if (approvalItem.kind !== "request" || approvalItem.request.kind !== "approval") throw Error();
	const { publish } = setup({
		...samples.waitingForApproval,
		items: [{ ...approvalItem, request: { ...approvalItem.request, previewComplete: false } }],
	});
	expect((screen.getByText("Allow once") as HTMLButtonElement).disabled).toBe(true);
	publish({ ...samples.waitingForApproval, state: "history-only" });
	expect(screen.queryByText("Allow once")).toBeNull();
});
it("validates questions and submits the selected id", async () => {
	const { port } = setup(samples.waitingForAnswer);
	const button = screen.getByText("Submit answer") as HTMLButtonElement;
	expect(button.disabled).toBe(true);
	fireEvent.click(screen.getAllByRole("radio")[0]);
	fireEvent.click(button);
	expect(port.respond).toHaveBeenCalledWith("req-2", { kind: "question", answers: { limit: { optionIds: ["3"] } } });
	await screen.findByText("Answered");
});
it("responds to a plan", async () => {
	const { port } = setup({ ...samples.waitingForApproval, items: [planItem] });
	fireEvent.click(screen.getByText("Approve plan"));
	expect(port.respond).toHaveBeenCalledWith("req-3", { kind: "plan", approved: true });
	await screen.findByText("Answered");
});
it("edits the paused queue independently", () => {
	const { port, onDraftChange } = setup(samples.interrupted);
	fireEvent.click(screen.getByText("Edit"));
	fireEvent.change(screen.getByLabelText("Edit"), { target: { value: "Later" } });
	fireEvent.click(screen.getByText("Save"));
	fireEvent.click(screen.getByText("Resume queue"));
	expect(port.editQueued).toHaveBeenCalledWith("n1", "Later");
	expect(port.resumeQueue).toHaveBeenCalledOnce();
	expect(onDraftChange).not.toHaveBeenCalled();
});
it("keeps the reader above incoming messages until jump", () => {
	const { container, publish } = setup(samples.idle);
	const el = container.querySelector<HTMLElement>("[data-agent-terminal]")!;
	Object.defineProperties(el, { scrollHeight: { value: 800 }, clientHeight: { value: 200 } });
	el.scrollTop = 100;
	fireEvent.scroll(el);
	publish(samples.streaming);
	expect(el.scrollTop).toBe(100);
	fireEvent.click(screen.getByText("Jump to latest"));
	expect(el.scrollTop).toBe(800);
});
it("renders safe markdown and leaves unfinished fences literal", () => {
	const { container } = render(
		<Markdown
			text={
				"# Title\n- one\n\n<script>bad</script> ![x](https://example.com/x) [bad](javascript:alert) [ok](https://example.com)\n\n```ts\nlet a"
			}
		/>,
	);
	expect(container.querySelector("script,img")).toBeNull();
	expect(screen.getAllByRole("link")).toHaveLength(1);
	expect(screen.getByRole("heading").textContent).toBe("Title");
	expect(container.querySelector("pre")?.textContent).toContain("```ts");
});

it("anchors the existing row when history is prepended", async () => {
	const { container, port, publish } = setup(samples.idle);
	const el = container.querySelector<HTMLElement>("[data-agent-terminal]")!;
	const row = el.querySelector("li")!;
	vi.spyOn(row, "getBoundingClientRect").mockImplementation(
		() => new DOMRect(0, row.previousElementSibling ? 215 : 15, 300, 40),
	);
	vi.mocked(port.loadEarlier).mockImplementation(async () => {
		publish({
			...samples.idle,
			hasEarlier: false,
			items: [{ id: "prev", turnId: "prev", kind: "message", role: "user", text: "Earlier" }, ...samples.idle.items],
		});
	});
	await act(async () => {
		fireEvent.click(screen.getByText("Load earlier messages"));
	});
	expect(el.scrollTop).toBe(200);
});
it("opens a recorded diff on demand and forwards the workspace path", async () => {
	const { onOpenFile } = setup(samples.idle);
	fireEvent.click(screen.getByText("Searched 1 time, read 1 file, edited 1 file"));
	const details = (await screen.findByText("Edited")).closest("details")!;
	expect(details.open).toBe(false);
	fireEvent.click(details.querySelector("summary")!);
	fireEvent.click(await screen.findByText("Open file"));
	expect(onOpenFile).toHaveBeenCalledWith("src/retry.ts");
	expect(details.textContent).toContain("while");
});
it("retains the first article across a thousand-item update", () => {
	const items = Array.from({ length: 1000 }, (_, n) => ({
		id: String(n),
		turnId: String(n),
		kind: "message" as const,
		role: "assistant" as const,
		text: "Item " + n,
	}));
	const { container, publish } = setup({ ...samples.working, items });
	const first = container.querySelector("article");
	publish({ ...samples.working, items: [...items, { ...items[0], id: "next" }] });
	expect(container.querySelectorAll("article")).toHaveLength(1001);
	expect(container.querySelector("article")).toBe(first);
});
it("hides unavailable actions and blocks disconnected requests", () => {
	const { publish } = setup({
		...samples.working,
		capabilities: { ...samples.working.capabilities, send: false, stop: false, openInMonitor: false },
	});
	expect(screen.queryByText("Stop")).toBeNull();
	expect(screen.queryByText("Open in Monitor")).toBeNull();
	expect(screen.queryByLabelText("Ask a follow-up")).toBeNull();
	publish({ ...samples.waitingForApproval, state: "disconnected" });
	expect(screen.queryByText("Allow once")).toBeNull();
});

it("shows quiet delivery and a project prompt", () => {
	const { publish } = setup(samples.empty);
	expect(screen.getByPlaceholderText(/Ask anything about /)).toBeTruthy();
	expect(screen.queryByText("Ready")).toBeNull();
	publish(samples.idle);
	expect(screen.queryByText("Sent")).toBeNull();
	expect(screen.queryByText("You")).toBeNull();
	expect(screen.getByText(/4.2 s/)).toBeTruthy();
});

it("lets the user manage a held queue without dispatch", () => {
	const { port } = setup({ ...samples.waitingInTerminal, queue: samples.interrupted.queue, queuePaused: true });
	fireEvent.click(screen.getByText("Edit"));
	fireEvent.change(screen.getByLabelText("Edit"), { target: { value: "Next" } });
	fireEvent.click(screen.getByText("Save"));
	fireEvent.click(screen.getByText("Remove"));
	fireEvent.click(screen.getByText("Resume queue"));
	expect(port.editQueued).toHaveBeenCalledWith("n1", "Next");
	expect(port.removeQueued).toHaveBeenCalledWith("n1");
	expect(port.resumeQueue).not.toHaveBeenCalled();
});

it("selects a titled transcript before showing the composer", () => {
	const conversation = sampleConversations.find((c) => c.candidates?.length)!;
	const { onPickTranscript, container } = setup(samples.empty, conversation);
	const { title, updatedAt, ...key } = conversation.candidates![0];
	expect(container.querySelector("textarea")).toBeNull();
	expect(container.textContent).not.toContain(key.sessionId);
	const row = screen.getByText(title).closest("button")!;
	expect(row.textContent).toContain(conversation.accountLabel);
	fireEvent.click(row);
	expect(onPickTranscript).toHaveBeenCalledWith(key);
});

it("keeps active steps visible and turns separate", () => {
	const step = {
		kind: "tool" as const,
		turnId: "a",
		status: "done" as const,
		tool: { kind: "mcp" as const, name: "mcp__linear__get_issue", target: "ABC" },
	};
	const { container } = setup({
		...samples.working,
		items: [
			{ ...step, id: "1" },
			{ ...step, id: "2", turnId: "b" },
			{ ...step, id: "3", turnId: "b", status: "running" },
		],
	});
	expect(container.textContent).not.toContain("mcp__");
	expect(screen.getAllByText(/Used linear: get issue/)).toHaveLength(3);
	expect(screen.getByText(/Running/)).toBeTruthy();
	expect(screen.queryByText(/Completed/)).toBeNull();
});

describe("after sending", () => {
	it("keeps only what was typed since, so nothing is sent twice", async () => {
		const { port, onDraftChange, rerender, ...props } = setup(samples.empty);
		let deliver!: (delivery: "queued") => void;
		vi.mocked(port.send).mockReturnValue(new Promise((resolve) => (deliver = resolve)));
		fireEvent.keyDown(screen.getByLabelText("Ask a follow-up"), { key: "Enter" });
		rerender(<Conversation {...props} port={port} onDraftChange={onDraftChange} draft="Hi and more" />);

		await act(async () => deliver("queued"));
		expect(onDraftChange).toHaveBeenCalledExactlyOnceWith(" and more");
	});

	it("clears the draft when a cancelled message went back to the queue", async () => {
		const { port, onDraftChange, publish } = setup(samples.empty);
		vi.mocked(port.send).mockImplementation(async () => {
			publish({ ...samples.empty, queue: [{ id: "q", text: "Hi" }], queuePaused: true });
			return "rejected";
		});
		fireEvent.click(screen.getByText("Send"));

		await waitFor(() => expect(onDraftChange).toHaveBeenCalledWith(""));
		expect(screen.queryByText("Couldn’t send")).toBeNull();
	});

	it("stops saying Sending… and Queued once that is over", async () => {
		const { port, publish } = setup(samples.empty);
		const sent = { id: "s", turnId: "s", kind: "message", role: "user", text: "Hi" } as const;
		vi.mocked(port.send).mockImplementation(async () => {
			publish({ ...samples.idle, items: [{ ...sent, delivery: "sending" }] });
			return "sending";
		});
		fireEvent.click(screen.getByText("Send"));
		await waitFor(() => expect(screen.getAllByText("Sending…")).toHaveLength(2));
		publish({ ...samples.idle, items: [{ ...sent, delivery: "accepted" }] });
		expect(screen.queryByText("Sending…")).toBeNull();
	});
});

describe("markdown an agent often writes", () => {
	const html = (text: string) => render(<Markdown text={text} />).container;

	it("keeps the numbers of a list with gaps", () => {
		const lists = html("1. one\n\n2. two\n\nNote\n\n3. three").querySelectorAll("ol");
		expect(Array.from(lists, (list) => list.start)).toEqual([1, 2, 3]);
	});

	it("reads a fence inside a list", () => {
		const view = html("1. Run:\n   ```bash\n   if x\n     y\n   ```\n2. Done");
		expect(view.querySelector("code")?.textContent).toBe("if x\n  y");
		expect(view.textContent).not.toContain("```");
	});

	it("keeps a longer fence open past a shorter one", () => {
		const view = html("````md\n```js\nx\n```\n````\n**after**");
		expect(view.querySelector("code")?.textContent).toBe("```js\nx\n```");
		expect(view.querySelector("strong")?.textContent).toBe("after");
	});

	it("doesn't take inline code at the start of a line for a fence", () => {
		expect(html("```ls``` lists files\n\nSome **text**").querySelector("strong")?.textContent).toBe("text");
	});
});
