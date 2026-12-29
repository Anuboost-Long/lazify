// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";

const text = (key: string, values?: Record<string, unknown>) => i18n.t(key, values);
const home = text(translation.Shortcuts.GoHome);
const browser = text(translation.Shortcuts.GoBrowser);
const saved = () => JSON.parse(localStorage.getItem("lazify-shortcuts") ?? "{}");

beforeEach(() => {
	localStorage.clear();
	vi.resetModules();
});
afterEach(cleanup);

async function mount(overrides: object = {}) {
	localStorage.setItem("lazify-shortcuts", JSON.stringify(overrides));
	const { KeyboardSection } = await import("@/features/settings/components/KeyboardSection");
	render(<KeyboardSection />);
}

const button = (key: string, action: string) => screen.getByRole("button", { name: text(key, { action }) });

it("refuses to reset a shortcut whose default keys another one now has", async () => {
	const swapped = { "go-home": "Mod+Shift+9", "go-browser": "Mod+1" };
	await mount(swapped);
	fireEvent.click(button(translation.Settings.ResetShortcutLabel, home));

	expect(saved()).toEqual(swapped);
	expect(screen.getByRole("alert").textContent).toContain(browser);

	fireEvent.click(button(translation.Settings.ResetShortcutLabel, browser));
	expect(screen.queryByRole("alert")).toBeNull();
	fireEvent.click(button(translation.Settings.ResetShortcutLabel, home));
	expect(saved()).toEqual({});
});

it("lets Shift+Tab move focus back while keys are being recorded", async () => {
	await mount();
	fireEvent.click(button(translation.Settings.ChangeShortcutLabel, home));

	const notPrevented = fireEvent.keyDown(document.body, { key: "Tab", code: "Tab", shiftKey: true });
	expect(notPrevented).toBe(true);
	expect(screen.queryByRole("alert")).toBeNull();
});

it("still resets everything at once when the keys were swapped", async () => {
	await mount({ "go-home": "Mod+4", "go-browser": "Mod+1" });
	fireEvent.click(screen.getByText(text(translation.Settings.ResetAllShortcuts)));
	expect(saved()).toEqual({});
});
