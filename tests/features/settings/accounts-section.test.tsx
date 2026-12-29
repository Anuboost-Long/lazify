// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AgentAccountsSection } from "@/features/settings/components/AgentAccountsSection";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";

const text = (key: string, values?: Record<string, unknown>) => i18n.t(key, values);
const stored = (activeId = "default") => ({
	accounts: [
		{ id: "acme", label: "Acme" },
		{ id: "beta", label: "Beta" },
	],
	activeId,
});
const card = (name: string) => within(screen.getByRole("region", { name }));
const api = {
	listAgentAccounts: vi.fn(),
	listAccountDetails: vi.fn(),
	getAgentUsage: vi.fn(),
	renameAgentAccount: vi.fn(),
	removeAgentAccount: vi.fn(),
	setActiveAgentAccount: vi.fn(),
};

beforeEach(() => {
	for (const call of Object.values(api)) call.mockReset().mockResolvedValue(undefined);
	api.listAgentAccounts.mockResolvedValue(stored());
	api.listAccountDetails.mockResolvedValue([]);
	api.getAgentUsage.mockResolvedValue({ agents: [] });
	vi.stubGlobal("lazify", api);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

async function confirmRemoving(name: string) {
	fireEvent.click(await screen.findByRole("button", { name: text(translation.Agents.AccountRemove, { name }) }));
	const dialogText = screen
		.getAllByText(text(translation.Agents.AccountRemoveConfirm, { name }))
		.find((element) => !element.closest("[inert]"))!;
	const dialog = dialogText.closest<HTMLElement>(".fixed")!;
	fireEvent.click(within(dialog).getByRole("button", { name: text(translation.GlobalTerm.Remove) }));
	return dialog;
}

it("closes the question and says why when an account can't be removed", async () => {
	api.removeAgentAccount.mockRejectedValue({ code: "IO", message: "disk is read-only" });
	render(<AgentAccountsSection />);
	const dialog = await confirmRemoving("Acme");

	expect((await screen.findByRole("alert")).textContent).toContain("disk is read-only");
	expect(dialog.hasAttribute("inert")).toBe(true);
	expect(screen.getByRole("region", { name: "Acme" })).toBeTruthy();
});

it("says why when an account can't be chosen for new sessions, and leaves the old one in use", async () => {
	api.setActiveAgentAccount.mockRejectedValue({ code: "IO", message: "disk is full" });
	render(<AgentAccountsSection />);
	await screen.findByRole("region", { name: "Beta" });
	fireEvent.click(card("Beta").getByText(text(translation.Agents.AccountUse)));

	expect((await screen.findByRole("alert")).textContent).toContain("disk is full");
	expect(card("Beta").queryByText(text(translation.Agents.AccountInUse))).toBeNull();
});

it("doesn't let a slow read put back the account that was in use before", async () => {
	render(<AgentAccountsSection />);
	await screen.findByRole("region", { name: "Beta" });

	let answerOldRead = (_value: unknown) => {};
	api.listAgentAccounts.mockImplementationOnce(() => new Promise((resolve) => (answerOldRead = resolve)));
	fireEvent.click(screen.getByRole("button", { name: text(translation.Agents.AccountRename, { name: "Acme" }) }));
	fireEvent.click(card("Acme").getByText(text(translation.GlobalTerm.Save)));
	await waitFor(() => expect(api.listAgentAccounts).toHaveBeenCalledTimes(2));

	api.listAgentAccounts.mockResolvedValue(stored("beta"));
	fireEvent.click(card("Beta").getByText(text(translation.Agents.AccountUse)));
	await card("Beta").findByText(text(translation.Agents.AccountInUse));
	await act(async () => answerOldRead(stored("default")));

	expect(card("Beta").queryByText(text(translation.Agents.AccountInUse))).not.toBeNull();
});

it("says why when who is signed in can't be read", async () => {
	api.listAccountDetails.mockRejectedValue({ code: "IO", message: "no home folder" });
	render(<AgentAccountsSection />);
	expect((await screen.findByRole("alert")).textContent).toContain("no home folder");
});
