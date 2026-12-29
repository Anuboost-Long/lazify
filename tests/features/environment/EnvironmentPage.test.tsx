// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { PortReaperSection } from "@/features/environment/components/PortReaperSection";
import { EnvironmentPage } from "@/features/environment/pages/EnvironmentPage";
import { translation as tr } from "@/i18n/translation";
import { CANNOT_CHECK } from "@/shared/lib/environment/tools/types";

const refreshSingleTool = vi.fn();
vi.mock("@/shared/hooks/use-lazify-store", () => ({ useLazifyStore: () => ({ refreshSingleTool }) }));
vi.mock("@/shared/hooks/use-interface-settings", () => ({
	useInterfaceSettings: () => ({ showTooltips: false }),
}));
vi.mock("react-i18next", async (original) => ({
	...(await original<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string, args?: { port?: string }) => (args?.port ? key + " " + args.port : key),
		i18n: { language: "en" },
	}),
}));
vi.mock("@/app/components/PageChrome", () => ({ PageActions: () => null }));
vi.mock("@/features/tools/catalog", () => ({ environmentTool: {} }));
vi.mock("@/features/tools/components/ToolCrumb", () => ({ ToolCrumb: () => null }));

const api = {
	listListeningProcesses: vi.fn(),
	killListeningProcess: vi.fn(),
	checkToolUpdate: vi.fn(),
	installTool: vi.fn(),
	updateTool: vi.fn(),
	uninstallTool: vi.fn(),
	nvmListVersions: vi.fn(),
	nvmUse: vi.fn(),
	nvmSetDefault: vi.fn(),
};
const update = { hasUpdate: true, latestVersion: "2", canCheck: true };
const success = { success: true, output: "action output" };
beforeEach(() => {
	vi.resetAllMocks();
	vi.stubGlobal("lazify", api);
	api.listListeningProcesses.mockResolvedValue([]);
	api.checkToolUpdate.mockResolvedValue(update);
	api.nvmListVersions.mockResolvedValue({ nvmAvailable: true, versions: [{ version: "20", current: true }] });
	api.nvmSetDefault.mockResolvedValue(success);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});
const g = tr.GlobalTerm;
const check = "Check for updates";
function page(names = ["alpha"], available = true) {
	const tools = names.map((name) => ({
		name,
		displayName: name,
		category: "system" as const,
		available,
		version: "1",
		installCommand: "install " + name,
		installNote: null,
		updateCommand: "update " + name,
		uninstallCommand: "remove " + name,
	}));
	render(<EnvironmentPage report={{ tools }} loading={false} onRefresh={vi.fn()} />);
}
const buttons = (name: string) => screen.getAllByRole("button", { name }) as HTMLButtonElement[];
const click = (name: string) => fireEvent.click(buttons(name).at(-1)!);
const visible = (name: string) => screen.findByRole("button", { name });
it("allows retry after rejection and distinguishes unavailable from current", async () => {
	api.checkToolUpdate
		.mockRejectedValueOnce(Error("offline"))
		.mockResolvedValueOnce(CANNOT_CHECK)
		.mockResolvedValueOnce({ ...CANNOT_CHECK, canCheck: true });
	page();
	click(check);
	await screen.findByText(/offline/);
	expect(buttons(check)[0].disabled).toBe(false);
	click(check);
	await screen.findByText("Couldn’t check for updates.");
	expect(screen.queryByRole("button", { name: g.Done })).toBeNull();
	click(check);
	await visible(g.Done);
	expect(screen.getByText(tr.UpdateToolModal.AlreadyLatest)).toBeTruthy();
});
it.each([0, 1])("keeps independent progress when check %i finishes first", async (first) => {
	const resolve: Array<(info: typeof update) => void> = [];
	api.checkToolUpdate.mockImplementation(() => new Promise<typeof update>((done) => resolve.push(done)));
	page(["alpha", "beta"]);
	const controls = buttons(check);
	controls.forEach((button) => fireEvent.click(button));
	expect(controls.map((b) => b.disabled)).toEqual([true, true]);
	await act(async () => resolve[first](update));
	expect(controls[first].disabled).toBe(false);
	expect(controls[1 - first].disabled).toBe(true);
	if (first === 0) expect(screen.queryByRole("button", { name: g.Update })).toBeNull();
	await act(async () => resolve[1 - first](update));
	await visible(g.Update);
	expect(screen.getAllByText("beta")).toHaveLength(2);
	expect(screen.getAllByText("alpha")).toHaveLength(1);
});
for (const [method, start, confirm] of [
	["installTool", g.Install, g.Install],
	["uninstallTool", g.Uninstall, g.Uninstall],
	["updateTool", check, g.Update],
] as const) {
	it.each([true, false])(`${method} keeps output and permits close (success %s)`, async (ok) => {
		if (ok) api[method].mockResolvedValue(success);
		else api[method].mockRejectedValue(Error("action output"));
		page(["alpha"], method !== "installTool");
		click(start);
		await visible(g.Cancel);
		expect(api[method]).not.toHaveBeenCalled();
		click(confirm);
		await screen.findByText("action output");
		await visible(g.Done);
		click(g.Close);
		expect(screen.queryByRole("button", { name: g.Done })).toBeNull();
		expect(refreshSingleTool).toHaveBeenCalledTimes(ok ? 1 : 0);
		if (ok) expect(refreshSingleTool).toHaveBeenCalledWith("alpha");
	});
}
for (const [method, label] of [
	["nvmUse", tr.NodeVersionModal.UseOnce],
	["nvmSetDefault", tr.NodeVersionModal.SetAsDefault],
	["nvmUse", tr.NodeVersionModal.SetAsDefault],
] as const) {
	it.each([true, false])(`${label} keeps ${method} failures visible (throws %s)`, async (throws) => {
		if (throws) api[method].mockRejectedValue(Error("node failure"));
		else api[method].mockResolvedValue({ success: false, output: "node failure" });
		page(["node"]);
		click(g.Versions);
		await visible(label);
		click(label);
		await screen.findByText("node failure");
		expect(buttons(label)[0].disabled).toBe(false);
		expect(refreshSingleTool).not.toHaveBeenCalled();
		if (method === "nvmSetDefault") expect(api.nvmUse).not.toHaveBeenCalled();
	});
}
it("reports an unreadable process list without claiming it is empty", async () => {
	api.listListeningProcesses.mockRejectedValue(Error("list denied"));
	page();
	await screen.findByText(/list denied/);
	expect(screen.queryByText(tr.PortReaper.Empty)).toBeNull();
});
const listener = {
	pid: 2,
	port: 3001,
	address: "127.0.0.1",
	command: "lazify",
	commandLine: "/Applications/Lazify.app/Contents/MacOS/lazify",
	isProtected: false,
};
it("locks protected processes, confirms all ports once and reports thrown errors", async () => {
	api.listListeningProcesses.mockResolvedValue([
		{ ...listener, pid: 1, port: 3000, isProtected: true },
		listener,
		{ ...listener, port: 3002 },
	]);
	api.killListeningProcess.mockRejectedValue(Error("kill denied"));
	render(<PortReaperSection />);
	await screen.findByText("3001");
	const summary = screen.getAllByText("Lazify")[0].closest("summary")!;
	expect(summary.parentElement?.hasAttribute("open")).toBe(false);
	fireEvent.click(summary);
	expect(screen.getByText("Locked")).toBeTruthy();
	expect(buttons("Stop Lazify")).toHaveLength(1);
	click("Stop Lazify");
	expect(api.killListeningProcess).not.toHaveBeenCalled();
	expect(screen.getByText(/3001, 3002/)).toBeTruthy();
	click(tr.PortReaper.Kill);
	await screen.findByText(/kill denied/);
	expect(api.killListeningProcess).toHaveBeenCalledTimes(1);
	expect(api.killListeningProcess).toHaveBeenCalledWith(2);
});

it("keeps expanded groups and stale rows but disables Stop on a failed refresh", async () => {
	api.listListeningProcesses
		.mockResolvedValueOnce([listener])
		.mockResolvedValueOnce([{ ...listener, port: 4000 }])
		.mockRejectedValue(Error("scan failed"));
	render(<PortReaperSection />);
	await screen.findByText("3001");
	const summary = screen.getAllByText("Lazify")[0].closest("summary")!;
	fireEvent.click(summary);
	click(g.Refresh);
	await screen.findByText("4000");
	expect(summary.parentElement?.hasAttribute("open")).toBe(true);
	click(g.Refresh);
	await screen.findByText(/scan failed/);
	expect(screen.getByText("4000")).toBeTruthy();
	expect(buttons("Stop Lazify")[0].disabled).toBe(true);
	expect(screen.queryByText(/projects running/)).toBeNull();
});

it("exposes the chosen Node version as pressed and updates it on selection", async () => {
	api.nvmListVersions.mockResolvedValue({
		nvmAvailable: true,
		versions: [
			{ version: "20", current: true },
			{ version: "22", current: false },
		],
	});
	page(["node"]);
	click(g.Versions);
	await screen.findByRole("button", { name: "20", pressed: true });
	click("22");
	expect(screen.getByRole("button", { name: "20", pressed: false })).toBeTruthy();
	expect(screen.getByRole("button", { name: "22", pressed: true })).toBeTruthy();
});

it("shows project details on demand and reports a rejected stop result", async () => {
	const project = { ...listener, command: "node", commandLine: "next-server (v16.5.3)", folder: "/Work/Admin_Portal" };
	api.listListeningProcesses.mockResolvedValue([project, { ...project, port: 3002, address: "*" }]);
	api.killListeningProcess.mockResolvedValue({ success: false, message: "Permission denied" });
	render(<PortReaperSection />);
	await screen.findByText("1 project running");
	expect(screen.getByText("Your projects").closest("details")?.open).toBe(true);
	const title = screen.getAllByText("Admin_Portal").at(-1)!;
	expect(title.closest("details")?.open).toBe(false);
	fireEvent.click(title.closest("summary")!);
	expect(screen.getByText(project.folder)).toBeTruthy();
	expect(screen.getByText(project.commandLine)).toBeTruthy();
	expect(screen.getByText("Process ID")).toBeTruthy();
	expect(screen.getByText("127.0.0.1:3001 · Only this computer")).toBeTruthy();
	expect(screen.getByText("*:3002 · Anyone on your network")).toBeTruthy();
	expect(buttons("Stop Admin_Portal")[0].classList.contains("text-error")).toBe(true);
	click("Stop Admin_Portal");
	click(tr.PortReaper.Kill);
	await screen.findByText("Permission denied");
	expect(api.killListeningProcess).toHaveBeenCalledTimes(1);
});

it("previews distinct agent names and distinguishes their folders and Stop buttons", async () => {
	api.listListeningProcesses.mockResolvedValue(
		["claude", "claude", "codex"].map((command, i) => ({
			...listener,
			pid: i + 1,
			port: 4000 + i,
			command,
			commandLine: command,
			folder: ["/Work/demo", "/Work/site", null][i],
		})),
	);
	render(<PortReaperSection />);
	const preview = await screen.findByText("Claude, Codex");
	expect(preview.closest("details")?.open).toBe(false);
	expect(preview.classList.contains("group-open/list:hidden")).toBe(true);
	fireEvent.click(preview.closest("summary")!);
	for (const folder of ["demo", "site"]) {
		expect(screen.getByText(folder).closest("summary")?.textContent).toContain("Claude");
		expect(buttons("Stop Claude " + folder)[0].classList.contains("text-error")).toBe(false);
	}
	expect(buttons("Stop Codex")).toHaveLength(1);
});

it("says what a tool is for and lists what is missing after what is installed", () => {
	const tool = (name: string, available: boolean) => ({
		name,
		displayName: name,
		category: "nodejs" as const,
		available,
		version: available ? "1" : null,
		installCommand: "install",
		installNote: null,
		updateCommand: "update",
		uninstallCommand: null,
	});
	const tools = [tool("pnpm", false), tool("node", true), tool("npm", true)];
	render(<EnvironmentPage report={{ tools }} loading={false} onRefresh={vi.fn()} />);

	expect(screen.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toEqual([
		"node",
		"npm",
		"pnpm",
	]);
	expect(screen.getByText("2 of 3 installed")).toBeTruthy();
	expect(screen.getByText("Runs JavaScript apps and dev servers")).toBeTruthy();
});

it("tells apart two projects of the same name by where they are, and shows the address to open", async () => {
	api.listListeningProcesses.mockResolvedValue(
		["/Users/me/Work/one/web", "/Users/me/Work/two/web"].map((folder, i) => ({
			...listener,
			pid: i + 1,
			port: 3000 + i,
			command: "node",
			commandLine: "next-server (v16)",
			folder,
		})),
	);
	render(<PortReaperSection />);

	expect((await screen.findByText("~/Work/one")).closest("summary")?.textContent).toContain("localhost:3000");
	expect(screen.getByText("~/Work/two").closest("summary")?.textContent).toContain("localhost:3001");
});
