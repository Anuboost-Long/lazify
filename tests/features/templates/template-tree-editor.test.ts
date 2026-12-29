// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useTemplateTree } from "@/features/templates/components/useTemplateTree";
import { isMac } from "@/shared/lib/shortcuts";
import type { ProjectTreeNode } from "@/shared/types/lazify";
import { useFileQuickOpen } from "@/shared/ui/command-palette/useFileQuickOpen";

const tree: ProjectTreeNode[] = [
	{
		id: "src",
		name: "src",
		type: "folder",
		source: "custom",
		locked: false,
		children: [
			{
				id: "app",
				name: "App.tsx",
				type: "file",
				source: "custom",
				locked: false,
				content: "export default App;",
				children: [],
			},
			{
				id: "styles",
				name: "styles.css",
				type: "file",
				source: "custom",
				locked: false,
				content: ".app {}",
				children: [],
			},
		],
	},
];

afterEach(() => cleanup());

describe("template tree editor", () => {
	it("opens, switches, reorders, and closes files through shared editor tabs", () => {
		const onTreeChange = vi.fn();
		const { result } = renderHook(() =>
			useTemplateTree({
				initialTree: tree,
				onTreeChange,
				replaceTreeOnInitialChange: true,
			}),
		);

		expect(result.current.openFiles.map((tab) => tab.name)).toEqual(["App.tsx"]);

		act(() => result.current.handleSelectNode("styles"));
		expect(result.current.openFiles.map((tab) => tab.name)).toEqual(["App.tsx", "styles.css"]);
		expect(result.current.activeFileNode?.id).toBe("styles");

		act(() => result.current.handleReorderOpenFiles("src/styles.css", "src/App.tsx"));
		expect(result.current.openFiles.map((tab) => tab.name)).toEqual(["styles.css", "App.tsx"]);

		act(() => result.current.handleCloseOpenFile("src/styles.css"));
		expect(result.current.activeFileNode?.id).toBe("app");

		act(() => result.current.handleCloseAllOpenFiles());
		expect(result.current.openFiles).toEqual([]);
		expect(result.current.activeFileNode).toBeNull();
	});

	it("indexes snapshot trees for the same Cmd/Ctrl+P quick-open search", () => {
		const onOpenFile = vi.fn();
		const { result } = renderHook(() => useFileQuickOpen(tree, onOpenFile));

		act(() => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "p",
					code: "KeyP",
					metaKey: isMac,
					ctrlKey: !isMac,
					bubbles: true,
				}),
			);
		});
		act(() => result.current.setQuery("styles"));

		expect(result.current.results[0]?.entry).toEqual(expect.objectContaining({ id: "styles", path: "src/styles.css" }));

		act(() => result.current.select(result.current.results[0].entry));
		expect(onOpenFile).toHaveBeenCalledWith(expect.objectContaining({ id: "styles" }));
		expect(result.current.open).toBe(false);
	});

	const editTree = (initialTree: ProjectTreeNode[]) =>
		renderHook(() =>
			useTemplateTree({
				initialTree,
				onTreeChange: () => undefined,
				replaceTreeOnInitialChange: true,
			}),
		).result;

	const rename = (result: ReturnType<typeof editTree>, id: string, name: string) => {
		act(() => result.current.handleStartRename(id));
		act(() => result.current.setRenameValue(name));
		act(() => result.current.handleCommitRename());
	};

	const namesInSrc = (result: ReturnType<typeof editTree>) => result.current.tree[0].children.map((node) => node.name);

	it.each(["..", ".", "../../outside.ts", "a/b.ts", String.raw`a\b.ts`])("refuses to rename a file to %s", (name) => {
		const result = editTree(tree);
		rename(result, "app", name);

		expect(namesInSrc(result)).toEqual(["App.tsx", "styles.css"]);
		expect(result.current.renameFailure).toEqual({ reason: "invalid", name });
	});

	it("refuses a name another file in the folder already has", () => {
		const result = editTree(tree);
		rename(result, "styles", "app.tsx");

		expect(namesInSrc(result)).toEqual(["App.tsx", "styles.css"]);
		expect(result.current.renameFailure).toEqual({ reason: "taken", name: "app.tsx" });
	});

	it("allows changing only the case, and odd but valid names", () => {
		const result = editTree(tree);
		rename(result, "app", "app.tsx");
		rename(result, "styles", "[...ស្លាក] $1 'x'.css");

		expect(namesInSrc(result)).toEqual(["app.tsx", "[...ស្លាក] $1 'x'.css"]);
		expect(result.current.renameFailure).toBeNull();
	});

	it("gives each new file and folder its own name", () => {
		const result = editTree(tree);
		for (const type of ["file", "file", "file", "folder"] as const) {
			act(() => result.current.handleSelectNode("src"));
			act(() => result.current.handleCreateEntry(type));
		}
		act(() => result.current.handleSelectNode("src"));
		act(() => result.current.handleCreateEntry("folder"));

		expect(namesInSrc(result)).toEqual([
			"App.tsx",
			"styles.css",
			"new-file.ts",
			"new-file-2.ts",
			"new-file-3.ts",
			"new-folder",
			"new-folder-2",
		]);
		const paths = result.current.openFiles.map((tab) => tab.path);
		expect(new Set(paths).size).toBe(paths.length);
	});

	it("shows a file that is still open after its neighbours' folder is deleted", () => {
		const readme: ProjectTreeNode = { ...tree[0].children[0], id: "readme", name: "README.md" };
		const result = editTree([...tree, readme]);
		act(() => result.current.handleSelectNode("readme"));
		act(() => result.current.handleSelectNode("styles"));
		act(() => result.current.handleDeleteNode("src"));

		expect(result.current.openFiles.map((tab) => tab.name)).toEqual(["README.md"]);
		expect(result.current.activeFileNode?.id).toBe("readme");
	});
});
