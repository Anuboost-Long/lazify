// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import type { ImportState } from "@/features/migration/hooks/useElectronImport";
import ImportPage from "@/features/migration/pages/ImportPage";
import type { ElectronImportResult } from "@/shared/lib/migration/electron-import";

afterEach(cleanup);

function showState(state: ImportState, granted: string[] = []) {
	const ignore = () => undefined;
	render(
		<ImportPage
			state={state}
			granted={granted}
			onImport={ignore}
			onNotNow={ignore}
			onChooseProjectFolders={ignore}
			onContinue={ignore}
		/>,
	);
}

function showProject(project: { exists: boolean }, granted: string[], folderError?: string) {
	const result: ElectronImportResult = {
		backupFolder: "/backups/one",
		database: null,
		files: { stores: [], folders: [] },
		settings: { imported: [], kept: [] },
		projects: [{ path: "/work/app", name: "app", ...project }],
	};
	showState({ kind: "done", result, folderError }, granted);
}

function showResult(stores: ElectronImportResult["files"]["stores"]) {
	const result: ElectronImportResult = {
		backupFolder: "/backups/one",
		database: null,
		files: { stores, folders: [{ name: "imported-templates", imported: 2, kept: 0 }] },
		settings: { imported: [], kept: [] },
		projects: [],
	};
	const ignore = () => undefined;
	render(
		<ImportPage
			state={{ kind: "done", result }}
			granted={[]}
			onImport={ignore}
			onNotNow={ignore}
			onChooseProjectFolders={ignore}
			onContinue={ignore}
		/>,
	);
}

it("mentions a file held in the backup without calling the import a problem", () => {
	showResult([{ name: "api-studio-environments.json", outcome: "held" }]);

	expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("New items copied");
	expect(screen.getByText(/api-studio-environments\.json/)).toBeTruthy();
});

it("asks for a review when a file is invalid", () => {
	showResult([{ name: "custom-agents.json", outcome: "invalid" }]);

	expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Review import results");
});

it("says a project is missing even when its parent folder can be opened", () => {
	showProject({ exists: false }, ["/work"]);

	expect(screen.getByText("Not found at this path")).toBeTruthy();
	expect(screen.queryByText("Access allowed")).toBeNull();
});

it("shows why a chosen folder couldn't be added", () => {
	showProject({ exists: true }, [], "The folder can't be listed");

	expect(screen.getByRole("alert").textContent).toContain("The folder can't be listed");
});

it("offers another try, without claiming anything was copied, when the data couldn't be read", () => {
	showState({ kind: "error", offer: null, message: "The profile can't be read" });

	expect(screen.getByRole("alert").textContent).toBe("The profile can't be read");
	expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
	expect(screen.getByRole("button", { name: "Not now" })).toBeTruthy();
});
