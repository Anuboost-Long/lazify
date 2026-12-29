// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ImportTemplatePage } from "@/features/templates/pages/ImportTemplatePage";

const refreshImportedTemplates = vi.hoisted(() => vi.fn());

vi.mock("@/shared/hooks/use-lazify-store", () => ({ useLazifyStore: () => ({ refreshImportedTemplates }) }));

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en", language: "en" } }),
}));

vi.mock("@/shared/ui/project-tree/adapters/imported-project/ImportedProjectTreePanel", () => ({
	ImportedProjectTreePanel: ({
		onSaveTemplate,
		projectName,
	}: {
		onSaveTemplate: (paths: string[], name: string, stack: string) => Promise<void>;
		projectName: string;
	}) => (
		<button type="button" onClick={() => void onSaveTemplate(["a.ts"], "Mine", "unknown")}>
			save {projectName}
		</button>
	),
}));

const scan = (projectPath: string) => ({
	projectName: projectPath.slice(1),
	projectPath,
	tree: [],
	stackDetection: {
		stack: "unknown",
		framework: "unknown",
		metaFramework: "unknown",
		packageManager: "unknown",
		commands: { install: "npm install" },
		confidence: 0,
		reasons: [],
		warnings: ["Invalid package.json."],
	},
});

const selectDirectory = vi.fn();
const importProjectIndexFromDirectory = vi.fn();
const saveImportedTemplate = vi.fn();
const onTemplateSaved = vi.fn();

beforeEach(() => {
	selectDirectory.mockResolvedValue("/app");
	importProjectIndexFromDirectory.mockImplementation(async (folder: string) => scan(folder));
	saveImportedTemplate.mockResolvedValue({ id: "mine" });
	refreshImportedTemplates.mockResolvedValue([]);
	onTemplateSaved.mockResolvedValue(undefined);
	vi.stubGlobal("lazify", { selectDirectory, importProjectIndexFromDirectory, saveImportedTemplate });
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 5)));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const open = () => render(<ImportTemplatePage onBack={vi.fn()} onTemplateSaved={onTemplateSaved} />);

async function openScanned() {
	const view = open();
	click("import_project.choose_folder");
	await settle();

	return view;
}

describe("importing a template", () => {
	it("opens one folder picker for a double click", async () => {
		selectDirectory.mockReturnValue(new Promise(() => undefined));
		open();
		click("import_project.choose_folder");
		click("import_project.choose_folder");
		await settle();

		expect(selectDirectory).toHaveBeenCalledTimes(1);
	});

	it("can choose again after the picker is cancelled or a folder can't be read", async () => {
		selectDirectory.mockResolvedValueOnce(null);
		importProjectIndexFromDirectory.mockRejectedValueOnce({ code: "PERMISSION_DENIED", message: "Not allowed." });
		open();
		click("import_project.choose_folder");
		await settle();
		click("import_project.choose_folder");
		await settle();
		expect(screen.getByRole("alert").textContent).toBe("Not allowed.");

		click("import_project.choose_folder");
		await settle();
		expect(screen.queryByRole("alert")).toBeNull();
		expect(screen.queryByRole("button", { name: "save app" })).not.toBeNull();
	});

	it("keeps the folder on screen when a rescan fails", async () => {
		await openScanned();
		importProjectIndexFromDirectory.mockRejectedValueOnce({ code: "NOT_FOUND", message: "Folder is gone." });
		click("global_term.rescan");
		await settle();

		expect(screen.getByRole("alert").textContent).toBe("Folder is gone.");
		expect(screen.queryByRole("button", { name: "save app" })).not.toBeNull();
	});

	it("opens the saved template even when the list can't be refreshed", async () => {
		await openScanned();
		refreshImportedTemplates.mockRejectedValue(new Error("Unexpected token in JSON"));
		click("save app");
		await settle();

		expect(onTemplateSaved).toHaveBeenCalledWith("mine");
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("does not open the template when the save finishes after the page was left", async () => {
		let finishSave!: (template: { id: string }) => void;
		saveImportedTemplate.mockReturnValue(new Promise((resolve) => (finishSave = resolve)));
		const view = await openScanned();
		click("save app");
		view.unmount();
		finishSave({ id: "mine" });
		await settle();

		expect(refreshImportedTemplates).toHaveBeenCalled();
		expect(onTemplateSaved).not.toHaveBeenCalled();
	});
});
