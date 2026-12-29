// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, Fragment, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PageChromeContext } from "@/app/components/PageChrome";
import { WorkspacePage } from "@/features/workspace/pages/WorkspacePage";
import { AlreadySyncedError } from "@/shared/hooks/lazify-store/use-workspace-projects";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

const navigate = vi.hoisted(() => vi.fn());

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: "en", language: "en" },
	}),
}));

vi.mock("react-router-dom", () => ({
	useNavigate: () => navigate,
}));

vi.mock("@/features/workspace/components/SessionsPane", () => ({
	SessionsPane: () => createElement("div", { "data-testid": "sessions-pane" }),
}));

vi.mock("@/shared/hooks/use-interface-settings", () => ({
	useInterfaceSettings: () => ({ showTooltips: false }),
}));

vi.mock("@/shared/hooks/use-date-time-format", () => ({
	useDateTimeFormat: () => ({ dateFormat: "YYYY-MM-DD", timeFormat: "24h" }),
	formatDate: () => "2026-08-03",
	formatTime: () => "00:00",
}));

function project(overrides: Partial<SyncedWorkspaceProject> = {}): SyncedWorkspaceProject {
	return {
		id: "demo",
		projectName: "Demo Project",
		projectPath: "/workspace/demo project",
		stack: "react-vite",
		framework: "react",
		metaFramework: "vite",
		packageManager: "npm",
		confidence: 1,
		lastSyncedAt: "2026-08-03T00:00:00.000Z",
		...overrides,
	};
}

// Pages put their actions in the shell's top bar; this stands in for it.
function Shell({ children }: Readonly<{ children: ReactNode }>) {
	const [actions, setActions] = useState<HTMLElement | null>(null);

	return createElement(
		Fragment,
		null,
		createElement("div", { ref: setActions }),
		createElement(PageChromeContext.Provider, { value: { crumb: null, actions } }, children),
	);
}

function renderPage(
	options: {
		projects?: SyncedWorkspaceProject[];
		onSyncProject?: (projectPath?: string | null) => Promise<SyncedWorkspaceProject | null>;
		onRemoveProject?: (projectPath: string) => void;
	} = {},
) {
	const onSyncProject = options.onSyncProject ?? vi.fn().mockResolvedValue(null);
	const onRemoveProject = options.onRemoveProject ?? vi.fn();

	render(
		createElement(
			Shell,
			null,
			createElement(WorkspacePage, {
				syncedProjects: options.projects ?? [],
				recentProjectPaths: [],
				activeProjectPath: null,
				onSyncProject,
				onRemoveProject,
			}),
		),
	);

	return { onSyncProject, onRemoveProject };
}

beforeEach(() => {
	navigate.mockReset();
	globalThis.requestAnimationFrame ??= (callback) => globalThis.setTimeout(callback, 0);
	globalThis.cancelAnimationFrame ??= (id) => globalThis.clearTimeout(id);
});

afterEach(() => cleanup());

describe("WorkspacePage empty state", () => {
	it("renders both entry points and the sessions pane", () => {
		renderPage();

		expect(screen.getAllByRole("button", { name: "workspace.add_new_project" })).toHaveLength(2);
		expect(screen.getByRole("button", { name: "workspace.sync_project" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "workspace.sync_existing" })).toBeTruthy();
		expect(screen.getByTestId("sessions-pane")).toBeTruthy();
	});

	it("opens project initialization from both Add New Project buttons", async () => {
		const user = userEvent.setup();
		renderPage();

		for (const button of screen.getAllByRole("button", { name: "workspace.add_new_project" })) {
			await user.click(button);
		}

		expect(navigate).toHaveBeenCalledTimes(2);
		expect(navigate).toHaveBeenNthCalledWith(1, "/init-project");
		expect(navigate).toHaveBeenNthCalledWith(2, "/init-project");
	});

	it("syncs from both empty-state sync buttons", async () => {
		const user = userEvent.setup();
		const { onSyncProject } = renderPage();

		await user.click(screen.getByRole("button", { name: "workspace.sync_project" }));
		await waitFor(() => expect(onSyncProject).toHaveBeenCalledTimes(1));
		await user.click(screen.getByRole("button", { name: "workspace.sync_existing" }));

		expect(onSyncProject).toHaveBeenCalledTimes(2);
		expect(onSyncProject).toHaveBeenNthCalledWith(1, undefined);
		expect(onSyncProject).toHaveBeenNthCalledWith(2, undefined);
	});

	it("disables every sync entry point while the folder sync is pending", async () => {
		let finish: ((value: null) => void) | undefined;
		const onSyncProject = vi.fn(
			() =>
				new Promise<null>((resolve) => {
					finish = resolve;
				}),
		);
		const user = userEvent.setup();
		renderPage({ onSyncProject });

		await user.click(screen.getByRole("button", { name: "workspace.sync_project" }));

		expect((screen.getByRole("button", { name: "workspace.sync_project" }) as HTMLButtonElement).disabled).toBe(true);
		expect((screen.getByRole("button", { name: "workspace.sync_existing" }) as HTMLButtonElement).disabled).toBe(true);

		finish?.(null);
		await waitFor(() =>
			expect((screen.getByRole("button", { name: "workspace.sync_project" }) as HTMLButtonElement).disabled).toBe(
				false,
			),
		);
	});

	it("shows sync errors and lets the dismiss button close them", async () => {
		const user = userEvent.setup();
		renderPage({ onSyncProject: vi.fn().mockRejectedValue(new Error("Already synced here")) });

		await user.click(screen.getByRole("button", { name: "workspace.sync_project" }));

		expect((await screen.findByRole("alert")).textContent).toContain("Already synced here");
		await user.click(screen.getByRole("button", { name: "global_term.dismiss" }));
		await waitFor(() => expect(screen.queryByRole("alert")).toBeNull(), { timeout: 1000 });
	});

	it("titles a failed sync by what went wrong", async () => {
		const user = userEvent.setup();
		const onSyncProject = vi.fn().mockRejectedValueOnce(new AlreadySyncedError(1));
		renderPage({ onSyncProject });

		await user.click(screen.getByRole("button", { name: "workspace.sync_project" }));
		expect((await screen.findByRole("alert")).textContent).toContain("workspace.already_synced");
		expect(screen.getByRole("alert").textContent).toContain("workspace.already_synced_desc");

		onSyncProject.mockRejectedValueOnce(new Error("Permission denied"));
		await user.click(screen.getByRole("button", { name: "workspace.sync_project" }));
		await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("workspace.sync_failed"));
	});
});

describe("WorkspacePage synced project controls", () => {
	it("exposes the selected project sort to assistive technology", async () => {
		const user = userEvent.setup();
		renderPage({ projects: [project()] });

		const recent = screen.getByRole("button", { name: "workspace.sort_by_recent" });
		const name = screen.getByRole("button", { name: "workspace.sort_by_name" });
		expect(recent.getAttribute("aria-pressed")).toBe("true");
		expect(name.getAttribute("aria-pressed")).toBe("false");

		await user.click(name);

		expect(recent.getAttribute("aria-pressed")).toBe("false");
		expect(name.getAttribute("aria-pressed")).toBe("true");
	});

	it("opens a project card at its encoded workspace route", async () => {
		const user = userEvent.setup();
		renderPage({ projects: [project()] });

		await user.click(screen.getByRole("button", { name: "Open Demo Project" }));

		expect(navigate).toHaveBeenCalledWith("/workspace/project/%2Fworkspace%2Fdemo%20project");
	});

	it("opens a focused project card with the Enter key", async () => {
		const user = userEvent.setup();
		renderPage({ projects: [project()] });

		screen.getByRole("button", { name: "Open Demo Project" }).focus();
		await user.keyboard("{Enter}");

		expect(navigate).toHaveBeenCalledOnce();
	});

	it("removes a project without also opening its card", async () => {
		const user = userEvent.setup();
		const { onRemoveProject } = renderPage({ projects: [project()] });

		await user.click(screen.getByRole("button", { name: "Remove Demo Project" }));

		expect(onRemoveProject).toHaveBeenCalledWith("/workspace/demo project");
		expect(navigate).not.toHaveBeenCalled();
	});

	it("resyncs only the selected card without opening it", async () => {
		const user = userEvent.setup();
		const { onSyncProject } = renderPage({ projects: [project()] });

		await user.click(screen.getByRole("button", { name: "workspace.resync" }));

		expect(onSyncProject).toHaveBeenCalledWith("/workspace/demo project");
		expect(navigate).not.toHaveBeenCalled();
	});

	it("disables the card Resync button while that project is syncing", async () => {
		let finish: ((value: null) => void) | undefined;
		const onSyncProject = vi.fn(
			() =>
				new Promise<null>((resolve) => {
					finish = resolve;
				}),
		);
		const user = userEvent.setup();
		renderPage({ projects: [project()], onSyncProject });

		const resync = screen.getByRole("button", { name: "workspace.resync" }) as HTMLButtonElement;
		await user.click(resync);
		expect(resync.disabled).toBe(true);

		finish?.(null);
		await waitFor(() => expect(resync.disabled).toBe(false));
	});

	it("keeps each project's sync state when two sync at once", async () => {
		const finish: Record<string, () => void> = {};
		const onSyncProject = vi.fn(
			(path?: string | null) => new Promise<null>((resolve) => (finish[path ?? ""] = () => resolve(null))),
		);
		const user = userEvent.setup();
		renderPage({
			projects: [project({ id: "a", projectPath: "/a" }), project({ id: "b", projectPath: "/b" })],
			onSyncProject,
		});
		const [first, second] = screen.getAllByRole("button", { name: "workspace.resync" }) as HTMLButtonElement[];
		await user.click(first);
		await user.click(second);
		expect([first.disabled, second.disabled]).toEqual([true, true]);

		finish[onSyncProject.mock.calls[0][0] ?? ""]();

		await waitFor(() => expect(first.disabled).toBe(false));
		expect(second.disabled).toBe(true);
	});

	it("does not remove a project while its sync would put it back", async () => {
		const user = userEvent.setup();
		const { onRemoveProject } = renderPage({
			projects: [project()],
			onSyncProject: vi.fn(() => new Promise<null>(() => {})),
		});
		await user.click(screen.getByRole("button", { name: "workspace.resync" }));
		await user.click(screen.getByRole("button", { name: "Remove Demo Project" }));

		expect(onRemoveProject).not.toHaveBeenCalled();
	});
});

it("shows a dash for a sync date it can't read", () => {
	renderPage({ projects: [project({ lastSyncedAt: "" })] });

	expect(screen.getByText(/last_synced —/)).toBeTruthy();
});
