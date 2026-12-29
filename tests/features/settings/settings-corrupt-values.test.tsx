// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const changeLanguage = vi.hoisted(() => vi.fn());
vi.mock("@/i18n/i18n", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/i18n/i18n")>()),
	changeLanguage,
}));

import { CodeThemeSection } from "@/features/settings/components/CodeThemeSection";
import { ExtensionCard } from "@/features/settings/components/ExtensionCard";
import { ExtensionInstallProgress } from "@/features/settings/components/ExtensionInstallProgress";
import { LanguageSection } from "@/features/settings/components/LanguageSection";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import type { ExtensionState, InstallJob } from "@/shared/lib/extensions";

const text = (key: string) => i18n.t(key);
const openHighlightingFolder = vi.fn();

beforeEach(() => {
	changeLanguage.mockReset();
	openHighlightingFolder.mockReset();
	vi.stubGlobal("lazify", { openHighlightingFolder });
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	localStorage.clear();
});

const themeSelect = () =>
	screen.getByRole("combobox", { name: text(translation.Settings.CodeThemeDark) }) as HTMLButtonElement;

it("shows a chosen code theme whose file is gone, not another theme's name", () => {
	render(<CodeThemeSection />);
	const select = themeSelect();
	expect(select.value).toBe("dark-plus");
	cleanup();

	localStorage.setItem("lazify-code-theme", JSON.stringify({ dark: "my-deleted-theme", light: "light-plus" }));
	vi.resetModules();
	return import("@/features/settings/components/CodeThemeSection").then((fresh) => {
		render(<fresh.CodeThemeSection />);
		expect(themeSelect().value).toBe("my-deleted-theme");
	});
});

it("says why when the themes folder can't be opened", async () => {
	openHighlightingFolder.mockRejectedValue({ code: "FAILED", message: "no such folder" });
	render(<CodeThemeSection />);
	fireEvent.click(screen.getByText(text(translation.GlobalTerm.Open)));
	expect((await screen.findByRole("alert")).textContent).toContain("no such folder");
});

it("ends on the language clicked last, even when the first one loads slower", async () => {
	const applied: string[] = [];
	const loads: Record<string, () => void> = {};
	changeLanguage.mockImplementation((language: string) =>
		new Promise<void>((resolve) => (loads[language] = resolve)).then(() => void applied.push(language)),
	);
	const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve)));
	render(<LanguageSection />);
	fireEvent.click(screen.getByText("ភាសាខ្មែរ"));
	fireEvent.click(screen.getByText("中文"));
	await settle();
	loads.cn?.();
	await settle();
	loads.kh();
	await settle();
	loads.cn();
	await settle();

	expect(applied.at(-1)).toBe("cn");
	expect(localStorage.getItem("lazify-language")).toBe("cn");
});

const extension = {
	entry: { id: "lint", displayName: "Lint", summary: "Finds problems" },
	installed: { version: "1.0.0", enabled: true },
	requirement: { satisfied: true },
	status: "installed",
} as unknown as ExtensionState;
const job = { id: "lint", stage: "downloading", receivedBytes: 30, totalBytes: 20, error: null } as InstallJob;

it("doesn't switch an extension on or off while it is being removed or updated", () => {
	const onToggle = vi.fn();
	const props = { extension, onToggle, onInstall: vi.fn(), onRemove: vi.fn() };
	const { rerender } = render(<ExtensionCard {...props} busy />);
	fireEvent.click(screen.getByRole("switch"));
	rerender(<ExtensionCard {...props} busy={false} job={job} />);
	fireEvent.click(screen.getByRole("switch"));
	expect(onToggle).not.toHaveBeenCalled();

	rerender(<ExtensionCard {...props} busy={false} />);
	fireEvent.click(screen.getByRole("switch"));
	expect(onToggle).toHaveBeenCalledWith(false);
});

it("never says more than all of a download has arrived", () => {
	render(<ExtensionInstallProgress job={job} />);
	expect(screen.getByText(/100%/)).toBeTruthy();
});
