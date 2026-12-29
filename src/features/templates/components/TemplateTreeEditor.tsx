import { useTemplateLabels } from "@/features/templates/labels";
import type { ProjectTreeNode } from "@/shared/types/lazify";
import { EditorTabBar } from "@/shared/ui/code/EditorTabBar";
import { FileQuickOpen } from "@/shared/ui/command-palette/FileQuickOpen";
import { ProjectTreeEditor } from "@/shared/ui/project-tree/core/ProjectTreeEditor";
import { ProjectTreeEditorPanel } from "@/shared/ui/project-tree/core/ProjectTreeEditorPanel";
import { TreeContextMenu } from "@/shared/ui/project-tree/TreeContextMenu";
import { Toast } from "@/shared/ui/toast/Toast";

import { useTemplateTree } from "./useTemplateTree";

interface TemplateTreeEditorProps {
	projectName: string;
	initialTree?: ProjectTreeNode[] | null;
	replaceTreeOnInitialChange?: boolean;
	onTreeChange: (tree: ProjectTreeNode[]) => void;
}

export function TemplateTreeEditor({
	projectName,
	initialTree,
	replaceTreeOnInitialChange = false,
	onTreeChange,
}: Readonly<TemplateTreeEditorProps>) {
	const labels = useTemplateLabels();
	const adapter = useTemplateTree({
		initialTree,
		onTreeChange,
		replaceTreeOnInitialChange,
	});

	return (
		<>
			<ProjectTreeEditorPanel
				projectName={projectName}
				projectPath={projectName}
				tree={adapter.tree}
				expandedIds={adapter.expandedIds}
				selectedId={adapter.selectedId}
				renamingId={adapter.renamingId}
				renameValue={adapter.renameValue}
				onSelect={adapter.handleSelectNode}
				onToggleExpand={adapter.handleToggleExpand}
				onCollapseAll={() => adapter.setExpandedIds([])}
				onCreateEntry={adapter.handleCreateEntry}
				onOpenContextMenu={adapter.handleOpenContextMenu}
				onRenameValueChange={adapter.setRenameValue}
				onCommitRename={adapter.handleCommitRename}
				onCancelRename={() => adapter.setRenamingId(null)}
				editor={
					<ProjectTreeEditor
						editable
						tabs={
							adapter.openFiles.length > 0 ? (
								<EditorTabBar
									tabs={adapter.openFiles}
									activePath={adapter.activeFilePath}
									onSelect={adapter.handleSelectOpenFile}
									onClose={adapter.handleCloseOpenFile}
									onReorder={adapter.handleReorderOpenFiles}
								/>
							) : undefined
						}
						activeTab={adapter.activeTab}
						onCloseAll={adapter.handleCloseAllOpenFiles}
						openTabCount={adapter.openFiles.length}
						selectedNode={adapter.activeFileNode}
						selectedFileState={
							adapter.activeFileNode?.type === "file"
								? {
										status: "loaded",
										content: adapter.activeFileNode.content ?? "",
									}
								: null
						}
						selectedPath={adapter.activeFilePath}
						onContentChange={adapter.handleContentChange}
					/>
				}
				contextMenu={
					<TreeContextMenu
						position={adapter.selectedContextNode ? adapter.contextMenu : null}
						onNewFile={() => adapter.handleCreateEntry("file")}
						onNewFolder={() => adapter.handleCreateEntry("folder")}
						onRename={() => adapter.handleStartRename(adapter.selectedContextNode!.id)}
						onDelete={() => adapter.handleDeleteNode(adapter.selectedContextNode!.id)}
					/>
				}
			/>

			{adapter.renameFailure ? (
				<Toast
					title={labels.renameFailed}
					message={
						adapter.renameFailure.reason === "taken"
							? labels.renameTaken(adapter.renameFailure.name)
							: labels.renameInvalid(adapter.renameFailure.name)
					}
					onClose={() => adapter.setRenameFailure(null)}
				/>
			) : null}

			<FileQuickOpen tree={adapter.tree} onOpenFile={(entry) => adapter.handleSelectNode(entry.id)} />
		</>
	);
}
