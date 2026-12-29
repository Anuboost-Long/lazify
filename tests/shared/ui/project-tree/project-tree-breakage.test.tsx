// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ImportedProjectIndexNode, ImportedProjectIndexResult } from "@/shared/types/lazify";
import { ProjectPickerPanel } from "@/shared/ui/project-picker/ProjectPickerPanel";
import { useImportedProjectTree } from "@/shared/ui/project-tree/adapters/imported-project/useImportedProjectTree";
import { useSyncedProjectTree } from "@/shared/ui/project-tree/adapters/synced-project/useSyncedProjectTree";
import { ProjectTreeEditor } from "@/shared/ui/project-tree/core/ProjectTreeEditor";
import { ProjectTreeList } from "@/shared/ui/project-tree/core/ProjectTreeList";
import { renameNodeWithPaths } from "@/shared/ui/project-tree/tree-edits";

const store = vi.hoisted(() => ({ syncWorkspaceProject: vi.fn(), setActiveProjectPath: vi.fn() }));
vi.mock("@/shared/hooks/use-lazify-store", () => ({ useLazifyStore: () => store }));

const file = (relativePath: string, root = "/p"): ImportedProjectIndexNode => ({
	id: relativePath,
	name: relativePath.split("/").at(-1)!,
	type: "file",
	relativePath,
	absolutePath: `${root}/${relativePath}`,
	children: [],
});
const folder = (relativePath: string, children: ImportedProjectIndexNode[]): ImportedProjectIndexNode => ({
	...file(relativePath),
	type: "folder",
	children,
});
const project = (tree: ImportedProjectIndexNode[], projectPath = "/p") =>
	({ projectPath, projectName: "p", tree }) as ImportedProjectIndexResult;

const flush = () => act(async () => void (await Promise.resolve()));
const lazify = (value: object) => Object.defineProperty(globalThis, "lazify", { configurable: true, value });

beforeEach(() => {
	localStorage.clear();
	Element.prototype.scrollIntoView = () => undefined;
	vi.stubGlobal(
		"ResizeObserver",
		class {
			constructor(private readonly changed: () => void) {}
			observe() {
				this.changed();
			}
			disconnect() {}
		},
	);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it("renames a folder to a name holding replacement patterns", () => {
	const renamed = renameNodeWithPaths(folder("pay", [file("pay/a.ts")]), "$&$$");
	expect(renamed.children[0]).toMatchObject({ relativePath: "$&$$/a.ts", absolutePath: "/p/$&$$/a.ts" });
});

describe("ProjectTreeList", () => {
	it("fills a tall panel when its nodes arrive after it was empty", () => {
		vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(2800);
		const nodes = Array.from({ length: 200 }, (_, index) => file(`f${index}.ts`));
		const list = (shown: typeof nodes) => (
			<ProjectTreeList nodes={shown} expandedIds={[]} density="compact" onSelect={vi.fn()} onToggleExpand={vi.fn()} />
		);
		const { rerender } = render(list([]));
		rerender(list(nodes));
		expect(screen.queryByText("f99.ts")).toBeTruthy();
	});

	it("does not commit or cancel a rename while an input method is composing", () => {
		const onCommitRename = vi.fn();
		const onCancelRename = vi.fn();
		render(
			<ProjectTreeList
				nodes={[file("a.ts")]}
				expandedIds={[]}
				renamingId="a.ts"
				renameValue="រូប"
				onSelect={vi.fn()}
				onToggleExpand={vi.fn()}
				onCommitRename={onCommitRename}
				onCancelRename={onCancelRename}
			/>,
		);
		const field = screen.getByRole("textbox");
		fireEvent.keyDown(field, { key: "Enter", isComposing: true });
		fireEvent.keyDown(field, { key: "Enter", keyCode: 229 });
		fireEvent.keyDown(field, { key: "Escape", isComposing: true });
		expect(onCommitRename).not.toHaveBeenCalled();
		expect(onCancelRename).not.toHaveBeenCalled();
	});
});

describe("the import tree", () => {
	const setup = () => {
		const onSaveTemplate = vi.fn();
		const tree = [file(".env"), folder("src", [file("src/a.ts")])];
		lazify({ readImportedProjectFile: async () => "" });
		const view = renderHook(() =>
			useImportedProjectTree({ initialConfirmedStack: "", onSaveTemplate, projectPath: "/p", tree }),
		);
		const rename = (id: string, name: string) => {
			const node = view.result.current.editableTree.find((candidate) => candidate.id === id)!;
			act(() => view.result.current.setContextMenu({ node, x: 0, y: 0 }));
			act(() => view.result.current.handleStartRename());
			act(() => view.result.current.setRenameValue(name));
			act(() => view.result.current.handleCommitRename());
		};
		const saved = async () => {
			await act(() => view.result.current.handleSaveTemplate());
			return onSaveTemplate.mock.lastCall?.[0];
		};
		return { ...view, rename, saved };
	};

	it("keeps a renamed file ticked, and leaves it out once unticked", async () => {
		const { result, rename, saved } = setup();
		rename("src", "source");
		expect(result.current.handleIsChecked("src")).toBe(true);

		act(() => result.current.handleToggleChecked("src"));
		expect(await saved()).toEqual([".env"]);
	});

	it("does not save a file that was renamed and then deleted", async () => {
		const { result, rename, saved } = setup();
		rename(".env", "secrets");
		act(() => result.current.setContextMenu({ node: result.current.editableTree[0], x: 0, y: 0 }));
		act(() => result.current.handleDeleteNode());
		expect(await saved()).toEqual(["src/a.ts"]);
	});

	it("closes its menu on Escape", () => {
		const { result } = setup();
		act(() => result.current.setContextMenu({ node: result.current.editableTree[0], x: 0, y: 0 }));
		fireEvent.keyDown(window, { key: "Escape" });
		expect(result.current.contextMenu).toBeNull();
	});
});

describe("the workspace tree", () => {
	const entry = { path: "a.ts", absolutePath: "/p/a.ts" } as Parameters<
		ReturnType<typeof useSyncedProjectTree>["handleOpenDiff"]
	>[0];

	it("asks for the git status again when the same project is scanned again", async () => {
		const getProjectGitStatus = vi.fn(async () => ({ branch: "main" }));
		lazify({ getProjectGitStatus });
		const { result, rerender } = renderHook(
			({ shown }) => useSyncedProjectTree({ allowGitStatus: true, project: shown }),
			{ initialProps: { shown: project([file("a.ts")]) } },
		);
		await flush();
		rerender({ shown: project([file("a.ts"), file("b.ts")]) });
		await flush();
		expect(result.current.gitStatus).toEqual({ branch: "main" });
	});

	it("survives a git status that can't be read", async () => {
		lazify({ getProjectGitStatus: () => Promise.reject(new Error("not a repository")) });
		const shown = project([]);
		const { result } = renderHook(() => useSyncedProjectTree({ allowGitStatus: true, project: shown }));
		await flush();
		expect(result.current).toMatchObject({ gitStatus: null, gitStatusLoading: false });
	});

	it("reads a diff again when it is closed and opened again", async () => {
		const getFileDiff = vi.fn().mockResolvedValueOnce("old").mockResolvedValue("new");
		lazify({ getFileDiff });
		const shown = project([file("a.ts")]);
		const { result } = renderHook(() => useSyncedProjectTree({ project: shown }));
		act(() => result.current.handleOpenDiff(entry));
		await flush();
		expect(result.current.selectedFileState?.content).toBe("old");

		act(() => result.current.handleCloseOpenFile("diff:/p/a.ts"));
		act(() => result.current.handleOpenDiff(entry));
		await flush();
		expect(result.current.selectedFileState?.content).toBe("new");

		act(() => result.current.handleCloseAllOpenFiles());
		act(() => result.current.handleOpenDiff(entry));
		await flush();
		expect(getFileDiff).toHaveBeenCalledTimes(3);
	});

	it("drops a definition found after the user moved to another project", async () => {
		let found: (hit: object) => void = () => undefined;
		lazify({
			findSymbolDefinition: () => new Promise((resolve) => (found = resolve)),
			readImportedProjectFile: async () => "",
		});
		const { result, rerender } = renderHook(({ shown }) => useSyncedProjectTree({ project: shown }), {
			initialProps: { shown: project([file("a.ts")]) },
		});
		act(() => void result.current.handleOpenSymbol("thing"));
		rerender({ shown: project([file("b.ts", "/q")], "/q") });
		await act(async () => found({ absolutePath: "/p/a.ts", line: 3 }));
		expect(result.current.openFiles).toEqual([]);
	});
});

describe("a finding clicked under the editor", () => {
	const text = Array.from({ length: 9 }, (_, index) => `line ${index + 1}`).join("\n");
	const editor = (name: string, focusLine: number | null) => (
		<ProjectTreeEditor
			selectedNode={{ name, type: "file", absolutePath: `/p/${name}` }}
			selectedFileState={{ status: "loaded", content: text }}
			focusLine={focusLine}
		/>
	);
	const marked = () =>
		[...document.querySelectorAll("[data-code-line]")].findIndex((line) => line.className.includes("bg-accent")) + 1;
	const reveal = async () => {
		await act(async () => void (await vi.advanceTimersByTimeAsync(400)));
		fireEvent.click(document.querySelector<HTMLElement>("[aria-expanded]")!);
		fireEvent.click(screen.getByText("Fix this"));
	};

	beforeEach(() => {
		vi.useFakeTimers();
		lazify({
			lintFile: async () => ({
				diagnostics: [
					{ source: "sonarlint", rule: "r", message: "Fix this", line: 7, column: 1, endLine: 7, endColumn: 3 },
				],
			}),
		});
	});
	afterEach(() => vi.useRealTimers());

	it("moves off the line go-to-definition left, and back for the next jump", async () => {
		const { rerender } = render(editor("a.txt", 2));
		expect(marked()).toBe(2);
		await reveal();
		expect(marked()).toBe(7);
		rerender(editor("a.txt", 4));
		expect(marked()).toBe(4);
	});

	it("does not mark the same line in the next file", async () => {
		const { rerender } = render(editor("a.txt", null));
		await reveal();
		expect(marked()).toBe(7);
		rerender(editor("b.txt", null));
		expect(marked()).toBe(0);
	});
});

it("does not open a project that finished syncing after the picker was closed", async () => {
	let synced: (project: object) => void = () => undefined;
	store.syncWorkspaceProject.mockReturnValue(new Promise((resolve) => (synced = resolve)));
	const onSelect = vi.fn();
	const { unmount } = render(<ProjectPickerPanel projects={[]} onSelect={onSelect} />);
	fireEvent.click(screen.getByRole("button"));
	unmount();
	await act(async () => synced({ projectPath: "/p" }));
	expect(onSelect).not.toHaveBeenCalled();
	expect(store.setActiveProjectPath).not.toHaveBeenCalled();
});
