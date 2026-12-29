// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { NewConversation } from "@/features/agent-chat/components/workspace/NewConversation";

import { pickOption } from "../../../shared/ui/form/pick-option";

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	localStorage.removeItem("lazify.chat.lastAgent");
});

const accounts = { accounts: [{ id: "work", label: "Work" }], activeId: "work" };
function setup(available = true, listAgentAccounts = vi.fn(async () => accounts)) {
	vi.stubGlobal("lazify", { listAgentAccounts });
	const props = {
		projects: [
			{ projectPath: "/app", projectName: "App" },
			{ projectPath: "/web", projectName: "Web" },
		],
		projectPath: "/app",
		agents: [
			{ id: "claude", label: "Claude", available },
			{ id: "codex", label: "Codex", available: true },
			{ id: "gemini", label: "Gemini", available: true },
		],
		onProjectChange: vi.fn(),
		onStart: vi.fn(async () => {}),
		onCancel: vi.fn(),
	};
	const view = render(<NewConversation {...props} />);
	return { ...view, props, input: screen.getByRole<HTMLTextAreaElement>("textbox") };
}

it("keeps the message across picker changes, starts with explicit choices and remembers the agent", async () => {
	const { props, input, rerender, unmount } = setup();
	await screen.findByText("Work");
	expect(screen.getByLabelText<HTMLButtonElement>("Account").value).toBe("work");
	fireEvent.change(input, { target: { value: "Check\nthis" } });
	pickOption(screen.getByLabelText("Project"), "/web");
	expect(props.onProjectChange).toHaveBeenCalledWith("/web");
	rerender(<NewConversation {...props} projectPath="/web" />);
	pickOption(screen.getByLabelText("Agent"), "codex");
	pickOption(screen.getByLabelText("Account"), "default");
	expect(screen.getByPlaceholderText("Ask anything about Web")).toBe(input);
	expect(input.value).toBe("Check\nthis");
	fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
	fireEvent.keyDown(input, { key: "Enter", isComposing: true });
	fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
	expect(props.onStart).not.toHaveBeenCalled();
	await act(async () => {
		fireEvent.keyDown(input, { key: "Enter" });
	});
	expect(props.onStart).toHaveBeenCalledExactlyOnceWith({
		projectPath: "/web",
		agentId: "codex",
		accountId: "default",
		firstMessage: "Check\nthis",
	});
	unmount();
	setup();
	await screen.findByText("Work");
	expect(screen.getByLabelText<HTMLButtonElement>("Agent").value).toBe("codex");
});

it("excludes unsupported agents, explains unavailable choices and blocks duplicate starts until failure", async () => {
	const { props, input } = setup(false);
	await screen.findByText("Work");
	expect(screen.queryByText("Gemini")).toBeNull();
	fireEvent.click(screen.getByLabelText("Agent"));
	const unavailable = screen.getByRole("option", { name: "Claude · Not installed" });
	expect(unavailable.getAttribute("aria-disabled")).toBe("true");
	fireEvent.keyDown(screen.getByRole("combobox", { name: "Agent" }), { key: "Escape" });
	expect(screen.getByLabelText<HTMLButtonElement>("Agent").value).toBe("codex");
	let fail!: (reason: Error) => void;
	props.onStart.mockImplementationOnce(
		() =>
			new Promise<void>((_, reject) => {
				fail = reject;
			}),
	);
	fireEvent.change(input, { target: { value: "  " } });
	fireEvent.keyDown(input, { key: "Enter" });
	expect(props.onStart).not.toHaveBeenCalled();
	fireEvent.change(input, { target: { value: "Help" } });
	fireEvent.click(screen.getByText("Start"));
	expect(screen.getByText("Starting…")).toBeTruthy();
	fireEvent.keyDown(input, { key: "Enter" });
	expect(props.onStart).toHaveBeenCalledTimes(1);
	fail(new Error("Agent offline"));
	expect((await screen.findByRole("alert")).textContent).toBe("Agent offline");
	expect(input.value).toBe("Help");
	fireEvent.click(screen.getByText("Start"));
	await waitFor(() => expect(props.onStart).toHaveBeenCalledTimes(2));
});

it("prevents starting with an unknown account, retries loading and cancels", async () => {
	const { props, input } = setup(true, vi.fn(async () => accounts).mockRejectedValueOnce(new Error()));
	await screen.findByRole("alert");
	fireEvent.change(input, { target: { value: "Hello" } });
	fireEvent.keyDown(input, { key: "Enter" });
	expect(props.onStart).not.toHaveBeenCalled();
	fireEvent.click(screen.getByText("Retry"));
	await screen.findByText("Work");
	fireEvent.click(screen.getByLabelText("Cancel"));
	expect(props.onCancel).toHaveBeenCalledOnce();
});
