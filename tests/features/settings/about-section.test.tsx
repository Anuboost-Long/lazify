// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DiagnosticsSection } from "@/features/settings/components/DiagnosticsSection";
import { UpdateSection } from "@/features/settings/components/UpdateSection";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import type { UpdateState } from "@/shared/types/lazify";

const text = (key: string, values?: Record<string, unknown>) => i18n.t(key, values);
let publish: (state: UpdateState) => void;
const api = {
	getUpdateState: vi.fn(),
	onUpdateStateChanged: vi.fn(),
	quitAndInstallUpdate: vi.fn(),
	getDiagnosticsPaths: vi.fn(),
	revealInFileManager: vi.fn(),
	openExternalUrl: vi.fn(),
};

beforeEach(() => {
	for (const call of Object.values(api)) call.mockReset().mockResolvedValue(undefined);
	api.onUpdateStateChanged.mockImplementation((callback: typeof publish) => {
		publish = callback;
		return () => undefined;
	});
	api.getDiagnosticsPaths.mockResolvedValue({ logFile: "/made/up/lazify.log", appVersion: "1.0.0" });
	vi.stubGlobal("lazify", api);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

function confirmRestart() {
	fireEvent.click(screen.getAllByText(text(translation.Settings.UpdateRestart))[0]);
	const dialog = screen.getByText(text(translation.Settings.UpdateInstallTitle)).closest<HTMLElement>(".fixed")!;
	fireEvent.click(within(dialog).getByText(text(translation.Settings.UpdateRestart)));
	return dialog;
}

it("closes the restart question so a failed install can be read", async () => {
	api.getUpdateState.mockResolvedValue({ status: "downloaded", version: "2.0.0" });
	api.quitAndInstallUpdate.mockImplementation(async () => publish({ status: "error", message: "no permission" }));
	render(<UpdateSection />);
	await screen.findByText(text(translation.Settings.UpdateDownloaded, { version: "2.0.0" }));
	const dialog = confirmRestart();

	expect(await screen.findByText(/no permission/)).toBeTruthy();
	expect(dialog.hasAttribute("inert")).toBe(true);
});

it("installs an update once, however often the restart is asked for", async () => {
	api.getUpdateState.mockResolvedValue({ status: "downloaded", version: "2.0.0" });
	let finish = () => {};
	api.quitAndInstallUpdate.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
	render(<UpdateSection />);
	await screen.findByText(text(translation.Settings.UpdateDownloaded, { version: "2.0.0" }));
	confirmRestart();
	confirmRestart();

	expect(api.quitAndInstallUpdate).toHaveBeenCalledTimes(1);
	await act(async () => finish());
});

it("doesn't give a made-up total or percentage when the download's size is unknown", async () => {
	api.getUpdateState.mockResolvedValue({
		status: "downloading",
		percent: 0,
		bytesPerSecond: 0,
		transferred: 12 * 1024 * 1024,
		total: 0,
	});
	render(<UpdateSection />);
	expect(await screen.findByText("12.0 MB")).toBeTruthy();
	expect(screen.queryByText(/0%/)).toBeNull();
});

it("says why when the log file can't be shown", async () => {
	api.revealInFileManager.mockRejectedValue({ code: "FAILED", message: "file does not exist" });
	render(<DiagnosticsSection />);
	await screen.findByText("/made/up/lazify.log");
	fireEvent.click(screen.getByText(text(translation.Settings.RevealLogs)));
	expect((await screen.findByRole("alert")).textContent).toContain("file does not exist");
});

it("says why when the log file's place can't be read, and still offers to report", async () => {
	api.getDiagnosticsPaths.mockRejectedValue({ code: "FAILED", message: "no data folder" });
	render(<DiagnosticsSection />);
	expect((await screen.findByRole("alert")).textContent).toContain("no data folder");
	fireEvent.click(screen.getByText(text(translation.Settings.ReportIssue)));
	await waitFor(() => expect(api.openExternalUrl).toHaveBeenCalled());
});
