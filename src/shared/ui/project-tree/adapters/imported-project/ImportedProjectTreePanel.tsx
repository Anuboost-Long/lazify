import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { TextInput } from "@/shared/ui/form/FormInput";
import { SelectInput } from "@/shared/ui/form/SelectInput";
import { LabelButton } from "@/shared/ui/LabelButton";
import { ProjectTreeEditor } from "@/shared/ui/project-tree/core/ProjectTreeEditor";
import { ProjectTreeEditorPanel } from "@/shared/ui/project-tree/core/ProjectTreeEditorPanel";
import { findNodeById } from "@/shared/ui/project-tree/indexed-tree-utils";
import { TreeContextMenu } from "@/shared/ui/project-tree/TreeContextMenu";
import { Tooltip } from "@/shared/ui/Tooltip";

import type { ImportedProjectTreePanelProps } from "./types";
import { useImportedProjectTree } from "./useImportedProjectTree";

const STACK_OPTIONS = [
	{ value: "react-vite", label: "React Vite" },
	{ value: "react-next", label: "React Next.js" },
	{ value: "react-cra", label: "React CRA" },
	{ value: "react-unknown", label: "React Other" },
	{ value: "react-native-expo", label: "React Native Expo" },
	{ value: "react-native-cli", label: "React Native CLI" },
	{ value: "node-api", label: "Node API" },
	{ value: "electron", label: "Electron" },
	{ value: "unknown", label: "Unknown / Other" },
];

export function ImportedProjectTreePanel({
	editable = false,
	initialConfirmedStack,
	onSaveTemplate,
	projectName,
	projectPath,
	tree,
}: Readonly<ImportedProjectTreePanelProps>) {
	const { t } = useTranslation();
	const adapter = useImportedProjectTree({
		initialConfirmedStack,
		onSaveTemplate,
		projectPath,
		tree,
	});
	const saveDisabledReason = adapter.confirmedStack ? null : t(translation.ProjectTree.SelectStackWarning);

	return (
		<ProjectTreeEditorPanel
			mode={editable ? "editable" : "readonly"}
			projectName={projectName}
			projectPath={projectPath}
			tree={adapter.editableTree}
			expandedIds={adapter.expandedIds}
			selectedId={adapter.selectedId}
			renamingId={adapter.renamingId}
			renameValue={adapter.renameValue}
			isChecked={adapter.handleIsChecked}
			onToggleChecked={adapter.handleToggleChecked}
			onSelect={(id) => {
				const node = findNodeById(adapter.editableTree, id);
				if (node) adapter.handleSelectNode(node);
			}}
			onToggleExpand={adapter.handleToggleExpand}
			onCollapseAll={() => adapter.setExpandedIds([])}
			onCreateEntry={editable ? adapter.handleCreateEntry : undefined}
			onOpenContextMenu={
				editable
					? (event, nodeId) => {
							const node = findNodeById(adapter.editableTree, nodeId);

							if (node) {
								const row = event.currentTarget.getBoundingClientRect();

								adapter.setContextMenu({ node, x: row.left, y: row.bottom + 4 });
							}
						}
					: undefined
			}
			onRenameValueChange={adapter.setRenameValue}
			onCommitRename={adapter.handleCommitRename}
			onCancelRename={() => {
				adapter.setRenamingId(null);
				adapter.setRenameValue("");
			}}
			headerAccessory={
				<div className="flex w-full flex-wrap items-center gap-2">
					<TextInput
						value={adapter.templateName}
						onChange={(event) => adapter.setTemplateName(event.target.value)}
						placeholder={t(translation.ProjectTree.TemplateNamePlaceholder)}
						size="md"
						className="min-w-0 flex-[1_1_16rem]"
					/>
					<SelectInput
						value={adapter.confirmedStack ?? ""}
						onChange={adapter.setConfirmedStack}
						aria-label={t(translation.ProjectTree.SelectStackFirst)}
						icon="code"
						size="md"
						className="w-auto! flex-[0_1_15rem]"
						options={[{ value: "", label: t(translation.ProjectTree.SelectStackFirst) }, ...STACK_OPTIONS]}
					/>
					<div className="px-1 text-xs font-medium tabular-nums text-muted">
						{t(translation.ProjectTree.FilesSelected, {
							selected: adapter.includedFilePaths.size,
							total: adapter.totalFileCount,
						})}
					</div>
					<Tooltip content={saveDisabledReason ?? undefined} side="top">
						<LabelButton
							label={translation.ProjectTree.SaveAsTemplate}
							variant="accent"
							loading={adapter.saveBusy}
							disabled={adapter.includedFilePaths.size === 0 || !adapter.confirmedStack}
							onClick={() => void adapter.handleSaveTemplate()}
							className="min-h-10 pointer-coarse:min-h-11"
						/>
					</Tooltip>
				</div>
			}
			editor={<ProjectTreeEditor selectedNode={adapter.selectedNode} selectedFileState={adapter.selectedFileState} />}
			contextMenu={
				editable ? (
					<TreeContextMenu
						position={adapter.contextMenu}
						onNewFile={() => adapter.handleCreateEntry("file")}
						onNewFolder={() => adapter.handleCreateEntry("folder")}
						onRename={adapter.handleStartRename}
						onDelete={adapter.handleDeleteNode}
					/>
				) : null
			}
		/>
	);
}
