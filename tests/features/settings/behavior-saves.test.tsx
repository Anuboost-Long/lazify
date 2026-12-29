// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { BehaviorSection } from "@/features/settings/components/BehaviorSection";
import { PackageManagerModal } from "@/features/settings/components/PackageManagerModal";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import type { DetectedTool } from "@/shared/types/lazify";

const text = (key: string) => i18n.t(key);
const api = { keepAwake: vi.fn(), setKeepAwake: vi.fn(), scanTools: vi.fn(), detectEditors: vi.fn() };
const awakeSwitch = () => screen.getByRole("switch", { name: text(translation.Settings.KeepAwake) });
const isOn = () => awakeSwitch().getAttribute("aria-checked") === "true";
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve)));

beforeEach(() => {
	localStorage.clear();
	for (const call of Object.values(api)) call.mockReset();
	api.keepAwake.mockResolvedValue(true);
	api.setKeepAwake.mockImplementation(async (enabled: boolean) => enabled);
	api.detectEditors.mockResolvedValue([]);
	vi.stubGlobal("lazify", api);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it("goes back to the saved choice and says why when keeping awake can't be saved", async () => {
	api.setKeepAwake.mockRejectedValue({ code: "IO", message: "disk is full" });
	render(<BehaviorSection />);
	await settle();
	fireEvent.click(awakeSwitch());

	expect((await screen.findByRole("alert")).textContent).toContain("disk is full");
	expect(isOn()).toBe(true);
});

it("keeps a click made before the saved choice was read", async () => {
	let answer = (_value: boolean) => {};
	api.keepAwake.mockImplementation(() => new Promise<boolean>((resolve) => (answer = resolve)));
	render(<BehaviorSection />);
	await settle();
	fireEvent.click(awakeSwitch());
	await act(async () => answer(true));
	await settle();

	expect(isOn()).toBe(false);
	expect(api.setKeepAwake).toHaveBeenLastCalledWith(false);
});

it("saves quick clicks one after the other, so the last one is what stays", async () => {
	const answers: (() => void)[] = [];
	api.setKeepAwake.mockImplementation(
		(enabled: boolean) => new Promise((resolve) => answers.push(() => resolve(enabled))),
	);
	render(<BehaviorSection />);
	await settle();
	fireEvent.click(awakeSwitch());
	fireEvent.click(awakeSwitch());
	await settle();
	expect(api.setKeepAwake.mock.calls).toEqual([[false]]);

	await act(async () => answers[0]());
	await settle();
	expect(isOn()).toBe(true);
	expect(api.setKeepAwake.mock.calls).toEqual([[false], [true]]);
	await act(async () => answers[1]());
});

it("shows the new choice when Settings is reopened while the save is still running", async () => {
	let saved = true;
	let finish = () => {};
	api.keepAwake.mockImplementation(async () => saved);
	api.setKeepAwake.mockImplementation(
		(enabled: boolean) =>
			new Promise((resolve) => {
				finish = () => {
					saved = enabled;
					resolve(enabled);
				};
			}),
	);
	const first = render(<BehaviorSection />);
	await settle();
	fireEvent.click(awakeSwitch());
	await settle();
	first.unmount();
	render(<BehaviorSection />);
	await settle();
	await act(async () => finish());
	await settle();

	expect(isOn()).toBe(false);
});

it("says a scan failed instead of showing every package manager as missing", async () => {
	api.scanTools.mockRejectedValue({ code: "IO", message: "no shell" });
	render(<BehaviorSection />);
	fireEvent.click(screen.getByText(text(translation.Settings.ScanPackageManagers)));

	expect((await screen.findByRole("alert")).textContent).toContain("no shell");
	expect(screen.getByText(text(translation.Settings.PackageManagerModalTitle)).closest("[inert]")).not.toBeNull();
});

it("scans afresh when asked, not from the last scan", async () => {
	api.scanTools.mockResolvedValue({ tools: [] });
	render(<BehaviorSection />);
	fireEvent.click(screen.getByText(text(translation.Settings.ScanPackageManagers)));
	await waitFor(() => expect(api.scanTools).toHaveBeenCalledWith(true));
	await settle();
});

it("forgets a package manager that was picked and then cancelled", () => {
	const tools = ["npm", "pnpm"].map((name) => ({ name, available: true, version: "1.0.0" })) as DetectedTool[];
	const props = { tools, current: "npm" as const, onSelect: vi.fn(), onClose: vi.fn() };
	const { rerender } = render(<PackageManagerModal open {...props} />);
	fireEvent.click(screen.getByText("pnpm"));
	rerender(<PackageManagerModal open={false} {...props} />);
	rerender(<PackageManagerModal open {...props} />);

	expect(screen.getByText("npm").closest("button")!.getAttribute("aria-pressed")).toBe("true");
	const dialog = within(screen.getByText("npm").closest<HTMLElement>(".fixed")!);
	fireEvent.click(dialog.getByText(text(translation.Settings.SelectPackageManager)));
	expect(props.onSelect).toHaveBeenCalledWith("npm");
});
