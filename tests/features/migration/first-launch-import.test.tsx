// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";

const electron = vi.hoisted(() => ({ hasImportedBefore: vi.fn(), offerElectronImport: vi.fn() }));
vi.mock("@/shared/lib/migration/electron-import", () => electron);

const { IMPORT_DISMISSED_KEY, useFirstLaunchImport } = await import("@/features/migration/hooks/useFirstLaunchImport");

beforeEach(() => {
	localStorage.clear();
	electron.hasImportedBefore.mockResolvedValue(false);
});

const wrapper = ({ children }: { children: ReactNode }) => (
	<MemoryRouter initialEntries={["/home"]}>{children}</MemoryRouter>
);

function launch() {
	let answer = (_: unknown) => {};
	electron.offerElectronImport.mockReturnValue(new Promise((resolve) => (answer = resolve)));
	const view = renderHook(
		() => {
			useFirstLaunchImport();
			return useLocation().pathname;
		},
		{ wrapper },
	);

	return { view, answer: () => act(async () => answer({})) };
}

it("opens the import screen when there is data to import", async () => {
	const { view, answer } = launch();
	await answer();

	expect(view.result.current).toBe("/import");
});

it("stays away when the user chose Not now while it was still looking", async () => {
	const { view, answer } = launch();
	await act(async () => undefined);
	localStorage.setItem(IMPORT_DISMISSED_KEY, "1");
	await answer();

	expect(view.result.current).toBe("/home");
});
