// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ grantedFolderPaths: vi.fn() }));
const electron = vi.hoisted(() => ({ offerElectronImport: vi.fn(), runElectronImport: vi.fn() }));

vi.mock("@/platform/folders", () => platform);
vi.mock("@/platform/fs", () => ({ FsError: class extends Error {}, stat: vi.fn() }));
vi.mock("@/shared/lib/migration/electron-import", () => electron);

const { useElectronImport } = await import("@/features/migration/hooks/useElectronImport");
const { syncedWorkspaceProjectsAtom } = await import("@/shared/hooks/lazify-store/atoms");

const chainError = (message: string) => ({ code: "PERMISSION_DENIED", message });
const offer = { report: {}, projects: [] };
const resultWith = (...paths: string[]) => ({
	backupFolder: "/backup",
	projects: paths.map((path) => ({ path, name: path, exists: true })),
});
const indexed = (projectPath: string) => ({ projectPath, projectName: projectPath, stackDetection: {} });

const importProjectIndexFromDirectory = vi.fn();
const selectDirectories = vi.fn();
let store: ReturnType<typeof createStore>;

beforeEach(() => {
	localStorage.clear();
	vi.resetAllMocks();
	store = createStore();
	platform.grantedFolderPaths.mockResolvedValue([]);
	electron.offerElectronImport.mockResolvedValue(offer);
	electron.runElectronImport.mockResolvedValue(resultWith());
	importProjectIndexFromDirectory.mockImplementation(async (path: string) => indexed(path));
	vi.stubGlobal("lazify", { importProjectIndexFromDirectory, selectDirectories });
});

afterEach(() => vi.unstubAllGlobals());

const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;

async function openImport(kind = "offer") {
	const view = renderHook(() => useElectronImport(), { wrapper });
	await waitFor(() => expect(view.result.current.state.kind).toBe(kind));

	return view;
}

it("finishes when the granted folders can't be read", async () => {
	platform.grantedFolderPaths.mockRejectedValue(chainError("No access"));
	const { result } = await openImport();
	await act(() => result.current.startImport().catch(() => undefined));

	expect(result.current.state.kind).toBe("done");
});

it("shows the result without waiting for a project that never finishes indexing", async () => {
	platform.grantedFolderPaths.mockResolvedValue(["/work"]);
	electron.runElectronImport.mockResolvedValue(resultWith("/work/huge"));
	importProjectIndexFromDirectory.mockReturnValue(new Promise(() => {}));
	const { result } = await openImport();
	act(() => void result.current.startImport());

	await waitFor(() => expect(result.current.state.kind).toBe("done"));
});

it("follows the import already running when the page is opened again", async () => {
	let finish = (_: unknown) => {};
	electron.runElectronImport.mockReturnValue(new Promise((resolve) => (finish = resolve)));
	const first = await openImport();
	act(() => void first.result.current.startImport());
	first.unmount();

	const second = await openImport("importing");
	await act(() => second.result.current.startImport());
	expect(electron.runElectronImport).toHaveBeenCalledTimes(1);

	await act(async () => finish(resultWith()));
	expect(second.result.current.state.kind).toBe("done");
});

it("starts one import when it is asked twice at once", async () => {
	const { result } = await openImport();
	const { startImport } = result.current;
	await act(() => Promise.all([startImport(), startImport()]));

	expect(electron.runElectronImport).toHaveBeenCalledTimes(1);
});

it("can be tried again after a failure", async () => {
	electron.runElectronImport.mockRejectedValueOnce(chainError("The disk is full"));
	const { result } = await openImport();
	await act(() => result.current.startImport());
	expect(result.current.state).toMatchObject({ kind: "error", message: "The disk is full" });

	await act(() => result.current.startImport());
	expect(result.current.state.kind).toBe("done");
});

it("leaves projects already in the workspace as they are on a second import", async () => {
	const listed = ["/work/c", "/work/a", "/work/b"].map((path) => ({
		id: path,
		projectPath: path,
		projectName: path,
		nodeVersion: "20.1.0",
	}));
	localStorage.setItem("lazify-workspace-projects", JSON.stringify(listed));
	platform.grantedFolderPaths.mockResolvedValue(["/work"]);
	electron.runElectronImport.mockResolvedValue(resultWith("/work/a", "/work/b", "/work/c", "/work/new"));
	const { result } = await openImport();
	await act(() => result.current.startImport());

	await waitFor(() => expect(store.get(syncedWorkspaceProjectsAtom)).toHaveLength(4));
	const projects = store.get(syncedWorkspaceProjectsAtom);
	expect(projects.map((project) => project.projectPath)).toEqual(["/work/new", "/work/c", "/work/a", "/work/b"]);
	expect(projects.slice(1).map((project) => project.nodeVersion)).toEqual(["20.1.0", "20.1.0", "20.1.0"]);
});

it("says why the data couldn't be read instead of claiming there is none, and checks again", async () => {
	electron.offerElectronImport.mockRejectedValueOnce(chainError("The profile can't be read"));
	const { result } = await openImport("error");
	expect(result.current.state).toMatchObject({ offer: null, message: "The profile can't be read" });

	await act(() => result.current.startImport());
	expect(result.current.state.kind).toBe("offer");
	expect(electron.runElectronImport).not.toHaveBeenCalled();
});

it("reports a folder that couldn't be added and still shows the access that was given", async () => {
	const { result } = await openImport();
	await act(() => result.current.startImport());
	selectDirectories.mockResolvedValue(["/work/a"]);
	importProjectIndexFromDirectory.mockRejectedValue(chainError("The folder can't be listed"));
	platform.grantedFolderPaths.mockResolvedValue(["/work/a"]);
	await act(() => result.current.chooseProjectFolders().catch(() => undefined));

	expect(result.current.granted).toEqual(["/work/a"]);
	expect(result.current.state).toMatchObject({ kind: "done", folderError: "The folder can't be listed" });

	importProjectIndexFromDirectory.mockImplementation(async (path: string) => indexed(path));
	await act(() => result.current.chooseProjectFolders());
	expect(result.current.state).toMatchObject({ kind: "done", folderError: "" });
});

it("opens one folder picker at a time", async () => {
	const { result } = await openImport();
	await act(() => result.current.startImport());
	selectDirectories.mockResolvedValue([]);
	await act(() => Promise.all([result.current.chooseProjectFolders(), result.current.chooseProjectFolders()]));

	expect(selectDirectories).toHaveBeenCalledTimes(1);
});
