// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NodeVersionModal } from "@/features/environment/components/NodeVersionModal";
import { PortReaperSection } from "@/features/environment/components/PortReaperSection";
import { groupListeners, isLocal } from "@/features/environment/lib/listeners";
import { EnvironmentPage } from "@/features/environment/pages/EnvironmentPage";
import { translation as tr } from "@/i18n/translation";

const refreshSingleTool = vi.fn();
vi.mock("@/shared/hooks/use-lazify-store", () => ({ useLazifyStore: () => ({ refreshSingleTool }) }));
vi.mock("@/shared/hooks/use-interface-settings", () => ({
	useInterfaceSettings: () => ({ showTooltips: false }),
}));
vi.mock("react-i18next", async (original) => ({
	...(await original<typeof import("react-i18next")>()),
	useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("@/app/components/PageChrome", () => ({ PageActions: () => null }));
vi.mock("@/features/tools/catalog", () => ({ environmentTool: {} }));
vi.mock("@/features/tools/components/ToolCrumb", () => ({ ToolCrumb: () => null }));

const chainError = (message: string) => ({ code: "failed", message });
const api = {
	listListeningProcesses: vi.fn(),
	killListeningProcess: vi.fn(),
	checkToolUpdate: vi.fn(),
	installTool: vi.fn(),
	uninstallTool: vi.fn(),
	nvmListVersions: vi.fn(),
	installNvm: vi.fn(),
};
const g = tr.GlobalTerm;
const nodes = (current: string) => ({
	nvmAvailable: true,
	versions: ["22", "20"].map((version) => ({ version, lts: null, current: version === current })),
});
const listener = {
	pid: 42,
	port: 3000,
	address: "*",
	command: "node",
	commandLine: "node node_modules/vite/bin/vite.js",
	folder: "/Work/demo",
	isProtected: false,
	isManaged: false,
};

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

beforeEach(() => {
	vi.resetAllMocks();
	vi.stubGlobal("lazify", api);
	api.listListeningProcesses.mockResolvedValue([]);
	api.killListeningProcess.mockResolvedValue({ success: true, message: "Stopped." });
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const button = (name: string) => screen.getAllByRole("button", { name }).at(-1) as HTMLButtonElement;
const click = (name: string) => fireEvent.click(button(name));

function page(tool: { available?: boolean; version?: string | null } = {}) {
	const tools = [
		{
			name: "codex",
			displayName: "Codex",
			category: "agents" as const,
			available: true,
			version: "1",
			installCommand: "install codex",
			installNote: null,
			updateCommand: "update codex",
			uninstallCommand: "remove codex",
			...tool,
		},
	];
	return <EnvironmentPage report={{ tools }} loading={false} onRefresh={vi.fn()} />;
}

describe("stopping a process", () => {
	async function askToStop() {
		render(<PortReaperSection />);
		await screen.findByText("localhost:3000");
		click("Stop demo");
	}

	it.each([
		["the process id now belongs to something else", [{ ...listener, commandLine: "/usr/local/bin/postgres" }]],
		["another process took the port", [{ ...listener, pid: 77 }]],
		["it holds a port the dialog never named", [listener, { ...listener, port: 5432 }]],
		["it became locked", [{ ...listener, isProtected: true }]],
		["nothing is listening any more", []],
	])("ends nothing when %s", async (_case, now) => {
		api.listListeningProcesses.mockResolvedValueOnce([listener]).mockResolvedValue(now);
		await askToStop();
		click(tr.PortReaper.Kill);

		await screen.findByText(/changed or ended/);
		expect(api.killListeningProcess).not.toHaveBeenCalled();
	});

	it("ends nothing when the check before stopping fails, and says why", async () => {
		api.listListeningProcesses.mockResolvedValueOnce([listener]).mockRejectedValue(chainError("lsof timed out"));
		await askToStop();
		click(tr.PortReaper.Kill);

		await screen.findByText("Couldn’t end the process. lsof timed out");
		expect(api.killListeningProcess).not.toHaveBeenCalled();
	});

	it("reads the list again after a stop that threw", async () => {
		api.killListeningProcess.mockImplementation(async () => {
			api.listListeningProcesses.mockResolvedValue([]);
			throw chainError("timed out");
		});
		api.listListeningProcesses.mockResolvedValue([listener]);
		await askToStop();
		click(tr.PortReaper.Kill);

		await screen.findByText(/timed out/);
		await screen.findByText(tr.PortReaper.Empty);
		expect(api.killListeningProcess).toHaveBeenCalledTimes(1);
	});

	it("sends one stop for a double click", async () => {
		const stop = deferred<{ success: boolean; message: string }>();
		api.killListeningProcess.mockReturnValue(stop.promise);
		api.listListeningProcesses.mockResolvedValue([listener]);
		await askToStop();
		const confirm = button(tr.PortReaper.Kill);
		fireEvent.click(confirm);
		fireEvent.click(confirm);
		await waitFor(() => expect(api.killListeningProcess).toHaveBeenCalled());
		await act(async () => stop.resolve({ success: true, message: "Stopped." }));

		expect(api.killListeningProcess).toHaveBeenCalledTimes(1);
	});
});

describe("checking for an update", () => {
	const update = { hasUpdate: true, latestVersion: "2", canCheck: true };

	it("does not open its dialog over the question about stopping a process", async () => {
		const check = deferred<typeof update>();
		api.checkToolUpdate.mockReturnValue(check.promise);
		api.listListeningProcesses.mockResolvedValue([listener]);
		render(page());
		await screen.findByText("localhost:3000");
		click("Check for updates");
		click("Stop demo");
		await act(async () => check.resolve(update));

		expect(button(tr.PortReaper.Kill)).toBeTruthy();
		expect(screen.queryByRole("button", { name: g.Update })).toBeNull();
	});

	it("does not offer to update a tool a rescan found missing", async () => {
		const check = deferred<typeof update>();
		api.checkToolUpdate.mockReturnValue(check.promise);
		const { rerender } = render(page());
		click("Check for updates");
		rerender(page({ available: false, version: null }));
		await act(async () => check.resolve(update));

		expect(screen.queryByRole("button", { name: g.Update })).toBeNull();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("does not show an answer about a version a rescan replaced", async () => {
		const check = deferred<typeof update>();
		api.checkToolUpdate.mockReturnValue(check.promise);
		const { rerender } = render(page());
		click("Check for updates");
		rerender(page({ version: "2" }));
		await act(async () => check.resolve(update));

		expect(screen.queryByRole("button", { name: g.Update })).toBeNull();
		expect(screen.getByRole("alert").textContent).toBe("Couldn’t check for updates.");
	});
});

describe("after an action", () => {
	it("says so when the tool can't be read again", async () => {
		api.installTool.mockResolvedValue({ success: true, output: "added 1 package" });
		refreshSingleTool.mockRejectedValue(chainError("probe failed"));
		render(page({ available: false, version: null }));
		click(g.Install);
		await screen.findByRole("button", { name: g.Cancel });
		click(g.Install);

		await screen.findByText(/Couldn’t read this tool again.*probe failed/);
	});

	it("drops an old check error once the tool is uninstalled", async () => {
		api.checkToolUpdate.mockRejectedValue(chainError("offline"));
		api.uninstallTool.mockResolvedValue({ success: true, output: "removed" });
		render(page());
		click("Check for updates");
		await screen.findByText(/offline/);
		click(g.Uninstall);
		await screen.findByRole("button", { name: g.Cancel });
		click(g.Uninstall);
		await screen.findByText("removed");

		expect(screen.queryByText(/offline/)).toBeNull();
	});
});

describe("Node versions", () => {
	const modal = (open = true) => <NodeVersionModal open={open} onClose={vi.fn()} />;

	it("reports a list that can't be read and offers a retry", async () => {
		api.nvmListVersions.mockRejectedValueOnce(chainError("shell missing")).mockResolvedValue(nodes("20"));
		render(modal());
		await screen.findByText("shell missing");
		expect(screen.queryByText(tr.NodeVersionModal.ScanningNvm)).toBeNull();
		click(g.Retry);

		await screen.findByRole("button", { name: "20", pressed: true });
	});

	it("keeps the chosen version when an answer from an earlier opening arrives late", async () => {
		const first = deferred<ReturnType<typeof nodes>>();
		api.nvmListVersions.mockReturnValueOnce(first.promise).mockResolvedValue(nodes("20"));
		const { rerender } = render(modal());
		rerender(modal(false));
		rerender(modal());
		await screen.findByRole("button", { name: "20", pressed: true });
		click("22");
		await act(async () => first.resolve(nodes("20")));

		expect(screen.getByRole("button", { name: "22", pressed: true })).toBeTruthy();
	});

	it("stays on the nvm install when an earlier list arrives late", async () => {
		const first = deferred<{ nvmAvailable: boolean; versions: [] }>();
		const missing = { nvmAvailable: false, versions: [] as [] };
		api.nvmListVersions.mockReturnValueOnce(first.promise).mockResolvedValue(missing);
		api.installNvm.mockReturnValue(new Promise(() => {}));
		const { rerender } = render(modal());
		rerender(modal(false));
		rerender(modal());
		await screen.findByRole("button", { name: tr.NodeVersionModal.InstallNvm });
		click(tr.NodeVersionModal.InstallNvm);
		await act(async () => first.resolve(missing));

		expect(screen.queryByRole("button", { name: tr.NodeVersionModal.InstallNvm })).toBeNull();
		expect(screen.getByText(tr.NodeVersionModal.InstallingNvm)).toBeTruthy();
	});
});

describe("naming listeners", () => {
	const python =
		"/opt/homebrew/Cellar/python@3.12/3.12.1/Frameworks/Python.framework/Versions/3.12/Resources/Python.app/Contents/MacOS/Python";

	it.each([
		["manage.py runserver", "Django"],
		["-m uvicorn main:app", "Uvicorn"],
		["-m http.server 8000", "Python"],
	])("lists a macOS framework Python running %s as a project", (args, runtime) => {
		const row = { ...listener, command: "Python", commandLine: `${python} ${args}` };
		expect(groupListeners([row]).projects).toMatchObject([{ name: "demo", runtime }]);
	});

	it.each([
		["/Users/me/Library/Application Support/Herd/bin/node /Work/demo/server.js", "node", "projects", "demo"],
		["/Users/me/Library/Application Support/Tool/helperd --port 3000", "helperd", "apps", "helperd"],
	] as const)("reads the program past a space in %s", (commandLine, command, group, name) => {
		expect(groupListeners([{ ...listener, command, commandLine }])[group]).toMatchObject([{ name }]);
	});

	it("knows an IPv4 loopback written as IPv6 is only this computer", () => {
		expect(isLocal("[::ffff:127.0.0.1]")).toBe(true);
		expect(isLocal("[::ffff:192.168.1.4]")).toBe(false);
	});
});
