// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { HandoffMenu } from "@/features/agents/components/handoff/HandoffMenu";
import i18n from "@/i18n/i18n";

import { pickOption } from "../../shared/ui/form/pick-option";
const mocks = vi.hoisted(() => ({ prepare: vi.fn(), open: vi.fn(async () => ({ runId: "new" })), paste: vi.fn() }));
vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/platform/agents", () => ({ agentRunAccount: async () => "a", openAgentTerminal: mocks.open }));
vi.mock("@/shared/lib/agents/accounts-store", () => ({
	DEFAULT_ACCOUNT_ID: "default",
	listAgentAccounts: async () => ({
		accounts: [
			{ id: "a", label: "A" },
			{ id: "b", label: "B" },
		],
	}),
}));
vi.mock("@/shared/lib/agents/claude-usage-api", () => ({
	getClaudeUtilization: async () => ({ live: true, fiveHour: { utilization: 100 } }),
}));
vi.mock("@/shared/lib/agents/codex-usage-api", () => ({ getCodexRateLimit: async () => null }));
vi.mock("@/shared/lib/agents/handoff/handoff", () => ({ prepareHandoff: mocks.prepare }));
vi.mock("@/shared/lib/terminal-paste", () => ({ pasteIntoTerminal: mocks.paste }));
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});
const accountField = () => screen.getAllByRole<HTMLButtonElement>("combobox")[1];
async function picker() {
	await i18n.changeLanguage("en");
	render(<HandoffMenu runId="old" agentId="claude" projectPath="/p" sessionId="s" />);
	fireEvent.click(screen.getByRole("button", { name: "Continue on another account" }));
	fireEvent.click(screen.getByText("Continue on another account"));
	await waitFor(() => expect(accountField().value).toBe("b"));
}
async function confirm() {
	fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
	expect(mocks.prepare).not.toHaveBeenCalled();
	fireEvent.click(await screen.findByRole("button", { name: /^confirm$/i }));
	await waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(1));
}
it("prefers B over exhausted Default and resumes the copied transcript after approval", async () => {
	mocks.prepare.mockResolvedValue({ method: "transcript", agentId: "claude", accountId: "b", sessionId: "copy" });
	await picker();
	fireEvent.click(accountField());
	expect(screen.queryByRole("option", { name: "A" })).toBeNull();
	fireEvent.click(screen.getByRole("option", { name: "B" }));
	await confirm();
	expect(mocks.prepare).toHaveBeenCalledWith({
		agentId: "claude",
		projectPath: "/p",
		sessionId: "s",
		fromAccountId: "a",
		toAccountId: "b",
		toAgentId: "claude",
	});
	expect(mocks.open).toHaveBeenCalledWith("claude", "/p", 120, 30, "copy", false, "b");
	expect(mocks.paste).not.toHaveBeenCalled();
});
it("pastes a brief into the fresh Codex run on Default", async () => {
	mocks.prepare.mockResolvedValue({ method: "brief", agentId: "codex", accountId: "default", prompt: "brief" });
	await picker();
	pickOption(screen.getAllByRole("combobox")[0], "codex");
	await waitFor(() => expect(accountField().value).toBe("default"));
	await confirm();
	expect(mocks.open).toHaveBeenCalledWith("codex", "/p", 120, 30, undefined, false, "default");
	expect(mocks.paste).toHaveBeenCalledWith("new", "brief");
});
