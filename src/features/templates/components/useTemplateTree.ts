import { useEffect, useMemo, useRef, useState } from "react";

import type { ProjectTreeNode } from "@/shared/types/lazify";
import type { EditorTab } from "@/shared/ui/code/EditorTabBar";
import {
	addChildNode,
	collectFolderIds,
	createNode,
	findContainingFolderId,
	findFirstFileId,
	findNode,
	getNodePath,
	mergeTrees,
	removeFromTree,
	slug,
	updateTree,
} from "@/shared/ui/project-tree/tree-utils";

interface UseTemplateTreeOptions {
	initialTree?: ProjectTreeNode[] | null;
	replaceTreeOnInitialChange?: boolean;
	onTreeChange: (tree: ProjectTreeNode[]) => void;
}

export interface RenameFailure {
	reason: "invalid" | "taken";
	name: string;
}

function findSiblings(nodes: ProjectTreeNode[], id: string): ProjectTreeNode[] | null {
	if (nodes.some((node) => node.id === id)) return nodes;

	for (const node of nodes) {
		const siblings = findSiblings(node.children, id);
		if (siblings) return siblings;
	}

	return null;
}

/** Ignores case, because macOS and Windows would write both names to one file. */
function hasName(nodes: ProjectTreeNode[], name: string) {
	return nodes.some((node) => node.name.toLowerCase() === name.toLowerCase());
}

function newEntryName(type: "file" | "folder", siblings: ProjectTreeNode[]) {
	const [base, extension] = type === "folder" ? ["new-folder", ""] : ["new-file", ".ts"];
	let name = `${base}${extension}`;

	for (let index = 2; hasName(siblings, name); index += 1) {
		name = `${base}-${index}${extension}`;
	}

	return name;
}

export function useTemplateTree({
	initialTree,
	onTreeChange,
	replaceTreeOnInitialChange = false,
}: UseTemplateTreeOptions) {
	const resolvedInitialTree = useMemo(() => initialTree ?? [], [initialTree]);
	const [tree, setTree] = useState<ProjectTreeNode[]>(resolvedInitialTree);
	const [selectedId, setSelectedId] = useState<string | null>(() => findFirstFileId(resolvedInitialTree));
	const [activeFileId, setActiveFileId] = useState<string | null>(() => findFirstFileId(resolvedInitialTree));
	const [openFileIds, setOpenFileIds] = useState<string[]>(() => {
		const firstFileId = findFirstFileId(resolvedInitialTree);
		return firstFileId ? [firstFileId] : [];
	});
	const [expandedIds, setExpandedIds] = useState<string[]>(() => collectFolderIds(resolvedInitialTree));
	const [renamingId, setRenamingId] = useState<string | null>(null);
	const [renameValue, setRenameValue] = useState("");
	const [renameFailure, setRenameFailure] = useState<RenameFailure | null>(null);
	const [contextMenu, setContextMenu] = useState<{
		x: number;
		y: number;
		nodeId: string;
	} | null>(null);
	const lastPublishedTreeRef = useRef<ProjectTreeNode[] | null>(null);
	const loadedTreeRef = useRef(resolvedInitialTree);

	useEffect(() => {
		lastPublishedTreeRef.current = tree;
		onTreeChange(tree);
	}, [onTreeChange, tree]);

	useEffect(() => {
		const incomingTree = initialTree ?? null;

		if (incomingTree && incomingTree === lastPublishedTreeRef.current) {
			loadedTreeRef.current = incomingTree;
			return;
		}

		if (replaceTreeOnInitialChange) {
			const hasUnsavedEdits = lastPublishedTreeRef.current !== loadedTreeRef.current;
			if (hasUnsavedEdits) return;

			loadedTreeRef.current = resolvedInitialTree;
			const firstFileId = findFirstFileId(resolvedInitialTree);
			setTree(resolvedInitialTree);
			setExpandedIds(collectFolderIds(resolvedInitialTree));
			setSelectedId(firstFileId);
			setActiveFileId(firstFileId);
			setOpenFileIds(firstFileId ? [firstFileId] : []);
			return;
		}

		setTree((current) => mergeTrees(resolvedInitialTree, current));
		setExpandedIds((current) => Array.from(new Set([...current, ...collectFolderIds(resolvedInitialTree)])));
		const firstFileId = findFirstFileId(resolvedInitialTree);
		setSelectedId((current) => current ?? firstFileId);
		setActiveFileId((current) => current ?? firstFileId);
		setOpenFileIds((current) => (current.length > 0 || !firstFileId ? current : [firstFileId]));
	}, [initialTree, replaceTreeOnInitialChange, resolvedInitialTree]);

	useEffect(() => {
		const closeContextMenu = () => setContextMenu(null);
		globalThis.addEventListener("click", closeContextMenu);
		return () => globalThis.removeEventListener("click", closeContextMenu);
	}, []);

	const activeFileNode = activeFileId ? findNode(tree, activeFileId) : null;
	const activeFilePath = activeFileId ? getNodePath(tree, activeFileId) : null;
	const openFiles = openFileIds.flatMap((id): EditorTab[] => {
		const node = findNode(tree, id);
		const path = getNodePath(tree, id);

		return node?.type === "file" && path ? [{ path, name: node.name, kind: "file", filePath: node.id }] : [];
	});
	const activeTab = openFiles.find((tab) => tab.filePath === activeFileId) ?? null;
	const selectedContextNode = contextMenu ? findNode(tree, contextMenu.nodeId) : null;

	const handleToggleExpand = (id: string) => {
		setExpandedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
	};

	const handleCommitRename = () => {
		const name = renameValue.trim();

		if (!renamingId || !name) {
			setRenamingId(null);
			return;
		}

		const targetNode = findNode(tree, renamingId);

		if (!targetNode) {
			setRenamingId(null);
			return;
		}

		const invalid = name === "." || name === ".." || /[/\\]/.test(name);
		const otherNodes = (findSiblings(tree, renamingId) ?? []).filter((node) => node.id !== renamingId);

		if (invalid || (name !== targetNode.name && hasName(otherNodes, name))) {
			setRenameFailure({ reason: invalid ? "invalid" : "taken", name });
			setRenamingId(null);
			return;
		}

		setRenameFailure(null);
		setTree((current) =>
			updateTree(current, renamingId, (node) => ({
				...node,
				name,
			})),
		);
		setRenamingId(null);
	};

	const handleDeleteNode = (nodeId: string) => {
		const node = findNode(tree, nodeId);

		if (!node) {
			return;
		}

		const nextTree = removeFromTree(tree, nodeId);
		const removedIds = new Set<string>();
		const collectIds = (target: ProjectTreeNode) => {
			removedIds.add(target.id);
			target.children.forEach(collectIds);
		};
		collectIds(node);

		setTree(nextTree);
		setSelectedId(findFirstFileId(nextTree));
		setOpenFileIds((current) => {
			const activeIndex = current.indexOf(activeFileId ?? "");
			const next = current.filter((id) => !removedIds.has(id));

			if (activeFileId && removedIds.has(activeFileId)) {
				setActiveFileId(next[activeIndex - 1] ?? next[activeIndex] ?? next.at(-1) ?? null);
			}

			return next;
		});
		setContextMenu(null);
	};

	const handleCreateEntry = (type: "file" | "folder") => {
		const parentId = selectedId ? findContainingFolderId(tree, selectedId) : null;
		const siblings = parentId ? (findNode(tree, parentId)?.children ?? []) : tree;
		const baseName = newEntryName(type, siblings);
		const newNode = createNode(
			baseName,
			type,
			"custom",
			false,
			[],
			`custom-${type}-${slug(baseName)}-${Date.now()}`,
			type === "file" ? "" : undefined,
		);

		setTree((current) => addChildNode(current, parentId, newNode));

		if (parentId) {
			setExpandedIds((current) => (current.includes(parentId) ? current : [...current, parentId]));
		}

		setSelectedId(newNode.id);
		if (type === "file") {
			setOpenFileIds((current) => [...current, newNode.id]);
			setActiveFileId(newNode.id);
		}
		setRenamingId(newNode.id);
		setRenameValue(baseName);
		setContextMenu(null);
	};

	const handleContentChange = (value: string) => {
		if (activeFileNode?.type !== "file") {
			return;
		}

		setTree((current) =>
			updateTree(current, activeFileNode.id, (node) => ({
				...node,
				content: value,
			})),
		);
	};

	const handleSelectNode = (nodeId: string) => {
		const node = findNode(tree, nodeId);
		setSelectedId(nodeId);

		if (node?.type !== "file") {
			return;
		}

		setOpenFileIds((current) => (current.includes(node.id) ? current : [...current, node.id]));
		setActiveFileId(node.id);
	};

	const handleSelectOpenFile = (path: string) => {
		const tab = openFiles.find((candidate) => candidate.path === path);

		if (tab) {
			setActiveFileId(tab.filePath);
			setSelectedId(tab.filePath);
		}
	};

	const handleCloseOpenFile = (path: string) => {
		const closingTab = openFiles.find((tab) => tab.path === path);

		if (!closingTab) {
			return;
		}

		setOpenFileIds((current) => {
			const index = current.indexOf(closingTab.filePath);
			const next = current.filter((id) => id !== closingTab.filePath);

			if (closingTab.filePath === activeFileId) {
				const fallbackId = next[index - 1] ?? next[index] ?? null;
				setActiveFileId(fallbackId);
				if (fallbackId) setSelectedId(fallbackId);
			}

			return next;
		});
	};

	const handleCloseAllOpenFiles = () => {
		setOpenFileIds([]);
		setActiveFileId(null);
	};

	const handleReorderOpenFiles = (fromPath: string, toPath: string) => {
		const fromId = openFiles.find((tab) => tab.path === fromPath)?.filePath;
		const toId = openFiles.find((tab) => tab.path === toPath)?.filePath;

		if (!fromId || !toId) {
			return;
		}

		setOpenFileIds((current) => {
			const from = current.indexOf(fromId);
			const to = current.indexOf(toId);
			if (from === -1 || to === -1 || from === to) return current;

			const next = [...current];
			const [moved] = next.splice(from, 1);
			next.splice(to, 0, moved);
			return next;
		});
	};

	const handleOpenContextMenu = (event: React.MouseEvent<HTMLButtonElement>, nodeId: string) => {
		event.preventDefault();
		setSelectedId(nodeId);

		setContextMenu({
			x: event.clientX,
			y: event.clientY,
			nodeId,
		});
	};

	const handleStartRename = (nodeId: string) => {
		const node = findNode(tree, nodeId);

		if (!node) {
			return;
		}

		setRenamingId(node.id);
		setRenameValue(node.name);
		setContextMenu(null);
	};

	return {
		activeFileNode,
		activeFilePath,
		activeTab,
		contextMenu,
		expandedIds,
		handleCloseAllOpenFiles,
		handleCloseOpenFile,
		handleCommitRename,
		handleContentChange,
		handleCreateEntry,
		handleDeleteNode,
		handleOpenContextMenu,
		handleReorderOpenFiles,
		handleSelectNode,
		handleSelectOpenFile,
		handleStartRename,
		handleToggleExpand,
		openFiles,
		renameFailure,
		renameValue,
		renamingId,
		selectedContextNode,
		selectedId,
		setContextMenu,
		setExpandedIds,
		setRenameFailure,
		setRenamingId,
		setRenameValue,
		tree,
	};
}
