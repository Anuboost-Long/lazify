// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AccountChoice } from "@/features/agents/components/agent-picker/AccountChoice";

const lazify = {
	listAgentAccounts: vi.fn(async () => ({
		accounts: [
			{ id: "ccgp", label: "CCGP" },
			{ id: "infinity", label: "Infinity" },
		],
		activeId: "ccgp",
	})),
	setActiveAgentAccount: vi.fn(async (_id: string) => undefined),
	renameAgentAccount: vi.fn(async (_id: string, _label: string) => undefined),
	addAgentAccount: vi.fn(async (label: string) => ({ id: label.toLowerCase(), label })),
};

beforeEach(() => vi.stubGlobal("lazify", lazify));
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	for (const fn of Object.values(lazify)) fn.mockClear();
});

const trigger = () => screen.getByRole("button", { name: /^Account:/ });
const openMenu = () => fireEvent.click(trigger());
const items = () => screen.getAllByRole("menuitemradio");

it("shows the stored account and saves the one picked", async () => {
	render(<AccountChoice />);
	await waitFor(() => expect(trigger().textContent).toContain("CCGP"));

	openMenu();
	expect(items().map((item) => item.textContent)).toEqual(["Default", "CCGP", "Infinity"]);
	expect(items().map((item) => item.getAttribute("aria-checked"))).toEqual(["false", "true", "false"]);

	fireEvent.click(screen.getByRole("menuitemradio", { name: "Infinity" }));

	expect(trigger().textContent).toContain("Infinity");
	expect(lazify.setActiveAgentAccount).toHaveBeenCalledWith("infinity");
});

it("keeps the picker one row tall however many accounts there are", async () => {
	lazify.listAgentAccounts.mockResolvedValueOnce({
		accounts: Array.from({ length: 12 }, (_, index) => ({ id: `a${index}`, label: `Account ${index}` })),
		activeId: "default",
	});
	render(<AccountChoice />);
	await screen.findByRole("button", { name: "Account: Default" });
	await waitFor(() => {
		openMenu();
		expect(items()).toHaveLength(13);
	});
	expect(screen.getAllByRole("button", { name: /^Account:/ })).toHaveLength(1);
});

it("renames the chosen account and refuses a name another account has", async () => {
	render(<AccountChoice />);
	await waitFor(() => expect(trigger().textContent).toContain("CCGP"));

	fireEvent.click(screen.getByRole("button", { name: "Rename CCGP" }));
	const field = screen.getByRole("textbox", { name: "Account name" });
	fireEvent.change(field, { target: { value: "infinity" } });
	expect(screen.getByRole("alert").textContent).toContain("already has that name");
	expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);

	fireEvent.change(field, { target: { value: "Client" } });
	fireEvent.click(screen.getByRole("button", { name: "Save" }));

	await waitFor(() => expect(lazify.renameAgentAccount).toHaveBeenCalledWith("ccgp", "Client"));
	await waitFor(() => expect(trigger().textContent).toContain("Client"));
});

it("cannot rename Default, and adds a new account as the chosen one", async () => {
	lazify.listAgentAccounts.mockResolvedValueOnce({ accounts: [], activeId: "default" });
	render(<AccountChoice />);
	await screen.findByRole("button", { name: "Account: Default" });
	expect(screen.queryByRole("button", { name: /^Rename/ })).toBeNull();

	fireEvent.click(screen.getByRole("button", { name: "Add account" }));
	fireEvent.change(screen.getByRole("textbox", { name: "Account name" }), { target: { value: "Work" } });
	fireEvent.click(screen.getByRole("button", { name: "Add" }));

	await waitFor(() => expect(trigger().textContent).toContain("Work"));
});
