// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	persistEditorTabs,
	readStoredEditorTabs,
} from "@/shared/ui/project-tree/adapters/synced-project/synced-tree/editor-tabs-storage";

const save = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

beforeEach(() => {
	localStorage.clear();
	vi.resetModules();
});
afterEach(cleanup);

describe("editor tabs", () => {
	const KEY = "lazify-editor-tabs";
	const tab = { path: "/p/a.ts", name: "a.ts", kind: "file" as const, filePath: "/p/a.ts" };

	it("keeps the tabs that can be read and drops the rest", () => {
		save(KEY, { "/p": { openFiles: [null, 3, { path: "/p/b.ts" }, tab], activeFilePath: 7 } });
		expect(readStoredEditorTabs("/p")).toEqual({ openFiles: [tab], activeFilePath: null });
	});

	it("reads a project whose entry is not one", () => {
		save(KEY, { "/p": "abc", "/q": { openFiles: "abc" } });
		expect(readStoredEditorTabs("/p")).toBeNull();
		expect(readStoredEditorTabs("/q")).toEqual({ openFiles: [], activeFilePath: null });
	});

	it.each(["null", "[]", "{broken", "7"])("saves again over %s", (raw) => {
		localStorage.setItem(KEY, raw);
		persistEditorTabs("/p", { openFiles: [tab], activeFilePath: tab.path });
		expect(readStoredEditorTabs("/p")).toEqual({ openFiles: [tab], activeFilePath: tab.path });
	});
});

it("route memory ignores an address that is not text", async () => {
	save("lazify-route-memory", { workspace: 5, tools: null });
	const { useRouteMemory } = await import("@/shared/hooks/use-route-memory");
	const { appRoute } = await import("@/app/app-routes");
	const { result } = renderHook(() => useRouteMemory());
	expect(result.current.recall(appRoute.workspace)).toBe(appRoute.workspace);
});

it("the project list keeps only entries that name a project", async () => {
	const whole = { projectPath: "/a", projectName: "a", lastSyncedAt: "2026-01-01", stack: "node-api" };
	save("lazify-workspace-projects", [null, "x", { projectName: "no path" }, whole, { projectPath: "/work/b" }]);
	const { readStoredWorkspaceProjects } = await import("@/shared/hooks/lazify-store/storage");
	const { sortByRecentlyOpened } = await import("@/shared/hooks/use-recent-projects");
	const projects = readStoredWorkspaceProjects();

	expect(projects[0]).toEqual(whole);
	expect(projects[1]).toMatchObject({ projectPath: "/work/b", projectName: "b" });
	expect(sortByRecentlyOpened(projects, []).map((project) => project.projectPath)).toEqual(["/a", "/work/b"]);
});

it("asks for the formatter settings again after a failed read", async () => {
	const formatterSettings = vi.fn().mockRejectedValueOnce(new Error("busy")).mockResolvedValue({ mode: "auto" });
	Object.defineProperty(globalThis, "lazify", { configurable: true, value: { formatterSettings } });
	const { useFormatterSettings } = await import("@/shared/hooks/use-formatter");
	const { act } = await import("@testing-library/react");

	const first = renderHook(() => useFormatterSettings());
	await act(async () => undefined);
	first.unmount();
	const second = renderHook(() => useFormatterSettings());
	await act(async () => undefined);
	expect(formatterSettings).toHaveBeenCalledTimes(2);
	expect(second.result.current.mode).toBe("auto");
});
