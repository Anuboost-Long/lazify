// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getWorkspaceProjectRoute } from "@/app/app-routes";
import { SyncedProjectPage } from "@/features/workspace/pages/SyncedProjectPage";
import type { ImportedProjectIndexResult, SyncedWorkspaceProject } from "@/shared/types/lazify";
import type { SidebarView } from "@/shared/ui/project-tree/sidebar/types";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en", language: "en" } }),
}));

vi.mock("@/app/components/PageChrome", () => ({
	PageActions: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	PageCrumb: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/features/env", () => ({ EnvPane: () => null }));
vi.mock("@/features/tasks/components/WorkspaceTaskModal", () => ({ WorkspaceTaskModal: () => null }));
vi.mock("@/features/workspace/components/HealthPane", () => ({ HealthPane: () => null }));
vi.mock("@/features/workspace/components/NodeVersionPane", () => ({
	NodeVersionPane: ({ onVersionChange }: { onVersionChange: (version: string) => void }) => (
		<button type="button" onClick={() => onVersionChange("v22")}>
			pin
		</button>
	),
}));
vi.mock("@/features/workspace/components/PackageVersionPane", () => ({ PackageVersionPane: () => null }));
vi.mock("@/features/workspace/components/ProjectAgentLauncher", () => ({ ProjectAgentLauncher: () => null }));
vi.mock("@/features/workspace/components/ProjectCodeActions", () => ({
	ProjectCodeActions: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/features/workspace/components/ScriptsPane", () => ({ ScriptsPane: () => null }));
vi.mock("@/features/workspace/components/sonar-scan/SonarScanPane", () => ({ SonarScanPane: () => null }));
vi.mock("@/features/workspace/components/SyncedProjectViewer", () => ({
	SyncedProjectViewer: ({ project, toolViews }: { project: ImportedProjectIndexResult; toolViews: SidebarView[] }) => (
		<div>
			<div data-testid="tree">{project.projectPath}</div>
			{toolViews.map((view) => (
				<div key={view.id}>{view.content}</div>
			))}
		</div>
	),
}));

const PATHS = ["/work/a", "/work/b", "/work/100% ខ្មែរ $x", "/work/a%20b", "/work/a b"];

const synced = (projectPath: string): SyncedWorkspaceProject => ({
	id: projectPath,
	projectName: projectPath,
	projectPath,
	stack: "react-vite",
	framework: "react",
	metaFramework: "vite",
	packageManager: "npm",
	confidence: 1,
	lastSyncedAt: "2026-08-03T00:00:00.000Z",
});

const index = (projectPath: string) => ({ projectPath, projectName: projectPath, tree: [] });

const bridge = {
	importProjectIndexFromDirectory: vi.fn(),
	installProjectDependencies: vi.fn(),
	listProjectPackages: vi.fn(),
	removeProjectPackage: vi.fn(),
	searchNpmPackages: vi.fn(),
};

const onActiveProject = vi.fn();

function Page() {
	const [projects, setProjects] = useState(() => PATHS.map(synced));
	const navigate = useNavigate();

	return (
		<>
			{PATHS.map((path) => (
				<button key={path} type="button" onClick={() => navigate(getWorkspaceProjectRoute(path))}>
					{`go ${path}`}
				</button>
			))}
			<SyncedProjectPage
				busy={false}
				syncedProjects={projects}
				onNodeVersionChange={(path, nodeVersion) =>
					setProjects((all) => all.map((item) => (item.projectPath === path ? { ...item, nodeVersion } : item)))
				}
				onActiveProject={onActiveProject}
			/>
		</>
	);
}

function open(path: string) {
	render(
		<MemoryRouter initialEntries={[getWorkspaceProjectRoute(path)]}>
			<Routes>
				<Route path="/workspace/project/:projectPath" element={<Page />} />
			</Routes>
		</MemoryRouter>,
	);
}

const go = (path: string) => fireEvent.click(screen.getByRole("button", { name: `go ${path}` }));

beforeEach(() => {
	for (const call of Object.values(bridge)) call.mockReset();
	onActiveProject.mockReset();
	bridge.importProjectIndexFromDirectory.mockImplementation(async (path: string) => index(path));
	bridge.listProjectPackages.mockResolvedValue([]);
	Object.defineProperty(globalThis, "lazify", { configurable: true, value: bridge });
});

afterEach(cleanup);

describe("SyncedProjectPage", () => {
	it.each(PATHS)("opens exactly the project in the address: %s", async (path) => {
		open(path);

		expect((await screen.findByTestId("tree")).textContent).toBe(path);
		expect(bridge.importProjectIndexFromDirectory).toHaveBeenCalledWith(path);
		expect(onActiveProject).toHaveBeenLastCalledWith(path);
	});

	it("takes the last project's files away while the next one loads", async () => {
		open("/work/a");
		await screen.findByTestId("tree");
		bridge.importProjectIndexFromDirectory.mockReturnValue(new Promise(() => {}));

		go("/work/b");

		expect(screen.queryByTestId("tree")).toBeNull();
		expect(screen.getByText("synced_project.loading")).toBeTruthy();
	});

	it("does not list the last project's packages under the next one", async () => {
		let answerForA: (value: unknown) => void = () => {};
		bridge.listProjectPackages.mockImplementation((path: string) =>
			path === "/work/a"
				? new Promise((resolve) => (answerForA = resolve))
				: Promise.resolve([{ name: "only-in-b", versionSpec: "1", isDev: false }]),
		);
		open("/work/a");
		await screen.findByTestId("tree");
		go("/work/b");
		await screen.findByText("only-in-b");

		await act(async () => answerForA([{ name: "only-in-a", versionSpec: "1", isDev: false }]));

		expect(screen.queryByText("only-in-a")).toBeNull();
		expect(screen.getByText("only-in-b")).toBeTruthy();
	});

	it("does not report one project's install on another", async () => {
		let finish: (value: unknown) => void = () => {};
		bridge.installProjectDependencies.mockReturnValue(new Promise((resolve) => (finish = resolve)));
		open("/work/a");
		await screen.findByTestId("tree");
		fireEvent.click(screen.getByRole("button", { name: "synced_project.install_dependencies" }));
		go("/work/b");
		await screen.findByTestId("tree");

		await act(async () => finish({ success: true }));

		expect(screen.queryByText("synced_project.install_success")).toBeNull();
	});

	it("keeps the open workbench when a Node version is pinned", async () => {
		open("/work/a");
		await screen.findByTestId("tree");
		fireEvent.click(screen.getByRole("button", { name: "pin" }));
		await waitFor(() => expect(onActiveProject).toHaveBeenCalled());
		await act(async () => {});

		expect(bridge.importProjectIndexFromDirectory).toHaveBeenCalledTimes(1);
	});
});
