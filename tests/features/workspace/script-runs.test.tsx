// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PtySession } from "@/shared/types/lazify";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en", language: "en" } }),
}));

vi.mock("@/shared/hooks/use-interface-settings", () => ({
	useInterfaceSettings: () => ({ showTooltips: false }),
}));

vi.mock("@/features/workspace/components/XTermPanel", () => ({
	XTermPanel: ({ runId }: { runId: string }) => <div data-testid="terminal">{runId}</div>,
}));

const PROJECT = "/workspace/demo";

function deferred<T>() {
	let resolve: (value: T) => void = () => {};
	const promise = new Promise<T>((done) => (resolve = done));
	return { promise, resolve };
}

const bridge = {
	listScripts: vi.fn(),
	listSessions: vi.fn(),
	onScriptStatus: vi.fn(),
	runScript: vi.fn(),
	restartScript: vi.fn(),
	stopScript: vi.fn(),
};

async function mountPane() {
	const { ScriptsPane } = await import("@/features/workspace/components/ScriptsPane");
	const view = render(<ScriptsPane projectPath={PROJECT} />);
	await screen.findByRole("button", { name: "scripts_pane.run" });
	return view;
}

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
	localStorage.clear();
	vi.resetModules();
	for (const call of Object.values(bridge)) call.mockReset().mockResolvedValue(undefined);
	bridge.listScripts.mockResolvedValue({ dev: "vite" });
	bridge.listSessions.mockResolvedValue([]);
	bridge.onScriptStatus.mockReturnValue(() => {});
	bridge.runScript.mockResolvedValue({ runId: "pty-new" });
	Object.defineProperty(globalThis, "lazify", { configurable: true, value: bridge });
});

afterEach(cleanup);

describe("script runs", () => {
	it("keeps a run started while the session list was still loading", async () => {
		const sessions = deferred<PtySession[]>();
		bridge.listSessions.mockReturnValue(sessions.promise);
		await mountPane();

		press("scripts_pane.run");
		expect((await screen.findByTestId("terminal")).textContent).toBe("pty-new");
		await act(async () => sessions.resolve([]));

		expect(screen.queryByText("scripts_pane.session_ended")).toBeNull();
		expect(screen.getByTestId("terminal").textContent).toBe("pty-new");
	});

	it("stops a run whose tab was closed before it started", async () => {
		const launch = deferred<{ runId: string }>();
		bridge.runScript.mockReturnValue(launch.promise);
		await mountPane();

		press("scripts_pane.run");
		press("global_term.close");
		await act(async () => launch.resolve({ runId: "pty-late" }));

		expect(bridge.stopScript).toHaveBeenCalledWith("pty-late");
		expect(screen.queryByTestId("terminal")).toBeNull();
	});

	it("stops a run that Stop was pressed on before it started", async () => {
		const launch = deferred<{ runId: string }>();
		bridge.runScript.mockReturnValueOnce(launch.promise);
		await mountPane();

		press("scripts_pane.run");
		press("scripts_pane.stop");
		// The same tab can run again at once, and only the first run is stopped.
		press("scripts_pane.run");
		await waitFor(() => expect(screen.getByTestId("terminal").textContent).toBe("pty-new"));
		await act(async () => launch.resolve({ runId: "pty-late" }));

		expect(bridge.stopScript.mock.calls).toEqual([["pty-late"]]);
		expect(screen.getByTestId("terminal").textContent).toBe("pty-new");
	});

	it("picks up a run that was still starting when the page was left", async () => {
		const launch = deferred<{ runId: string }>();
		bridge.runScript.mockReturnValue(launch.promise);
		const { unmount } = await mountPane();
		press("scripts_pane.run");
		unmount();

		const { ScriptsPane } = await import("@/features/workspace/components/ScriptsPane");
		render(<ScriptsPane projectPath={PROJECT} />);
		await screen.findByRole("button", { name: "scripts_pane.stop" });
		await act(async () => {});
		expect(screen.queryByText("scripts_pane.session_ended")).toBeNull();

		press("global_term.close");
		await act(async () => launch.resolve({ runId: "pty-late" }));
		expect(bridge.stopScript).toHaveBeenCalledWith("pty-late");
	});

	it("says so when a run could not be stopped, and keeps it running", async () => {
		bridge.stopScript.mockRejectedValue(new Error("no permission"));
		await mountPane();
		press("scripts_pane.run");
		await screen.findByTestId("terminal");
		fireEvent.click(screen.getAllByRole("button", { name: "scripts_pane.stop" })[0]);

		expect(await screen.findByText("no permission")).toBeTruthy();
		expect(screen.getByTestId("terminal").textContent).toBe("pty-new");
		expect(screen.queryByRole("button", { name: "scripts_pane.run" })).toBeNull();
	});

	it.each([
		"null",
		"[]",
		"{",
		JSON.stringify({ [PROJECT]: null }),
		JSON.stringify({ [PROJECT]: { tabs: [], activeTabId: "gone" } }),
		JSON.stringify({ [PROJECT]: { activeTabId: "tab-init" } }),
	])("opens on a fresh tab when the stored tabs are %s", async (stored) => {
		localStorage.setItem("lazify-script-tabs", stored);
		await mountPane();
		press("scripts_pane.run");

		expect((await screen.findByTestId("terminal")).textContent).toBe("pty-new");
	});
});
