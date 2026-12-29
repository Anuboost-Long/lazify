// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { InitProjectSelectionRoute } from "@/routes/InitProjectSelectionRoute";
import { TemplatesRoute } from "@/routes/TemplatesRoute";
import { damagedTemplateFilesAtom, initSourceModeAtom } from "@/shared/hooks/lazify-store/atoms";

vi.mock("react-i18next", async (original) => ({
	...(await original<typeof import("react-i18next")>()),
	useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en", language: "en" } }),
}));

const file = "/data/imported-templates/shop.json";
const good = {
	id: "good",
	name: "Good",
	description: "",
	sourceProjectPath: "/p",
	savedAt: "2026-08-03T00:00:00.000Z",
	fileCount: 1,
	stack: "unknown",
};
const api = { listImportedTemplates: vi.fn(), listDamagedTemplates: vi.fn(), revealInFileManager: vi.fn() };

beforeEach(() => {
	api.listImportedTemplates.mockResolvedValue([good]);
	api.listDamagedTemplates.mockResolvedValue([]);
	api.revealInFileManager.mockResolvedValue(undefined);
	vi.stubGlobal("lazify", api);
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

function open(page: React.ReactNode) {
	const store = createStore();
	store.set(damagedTemplateFilesAtom, [file]);
	store.set(initSourceModeAtom, "imported");
	render(
		<Provider store={store}>
			<MemoryRouter>{page}</MemoryRouter>
		</Provider>,
	);
}

it.each([
	["the templates page", <TemplatesRoute />],
	["the new project page", <InitProjectSelectionRoute />],
])("names the damaged file on %s until it is fixed", async (_, page) => {
	open(page);
	expect(screen.getByText("shop.json")).toBeTruthy();

	await act(async () => void fireEvent.focus(window));

	expect(screen.queryByText("shop.json")).toBeNull();
	expect(screen.getByText("Good")).toBeTruthy();
});

it("shows the file in Finder, and says why when it can't", async () => {
	api.revealInFileManager.mockRejectedValue({ code: "NOT_FOUND", message: "The file is gone" });
	open(<TemplatesRoute />);

	await act(async () => void fireEvent.click(screen.getByText("dmg_compiler.reveal_dmg")));

	expect(api.revealInFileManager).toHaveBeenCalledWith(file);
	expect(screen.getByText("The file is gone")).toBeTruthy();
});
