import clsx from "clsx";
import type { Dispatch } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { AtlasIndex } from "../lib/atlas-graph";
import { orderedChildren } from "../lib/atlas-layout";
import type { AtlasAction, AtlasView } from "../lib/atlas-navigation";

export const treeRowClass = (active: boolean) =>
	clsx(
		"flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs transition-colors",
		"focus-visible:outline-2 focus-visible:outline-accent",
		active ? "bg-accent/12 text-text" : "text-muted hover:bg-text/5 hover:text-text",
	);

/** The arrow beside a folder that shows or hides what's in it, without opening it. */
export function TreeToggle({ open, name, onToggle }: Readonly<{ open: boolean; name: string; onToggle: () => void }>) {
	const { t } = useTranslation();
	const label = t(open ? translation.CodeAtlas.HideFolder : translation.CodeAtlas.ShowFolder, { name });
	return (
		<button
			type="button"
			aria-expanded={open}
			aria-label={label}
			title={label}
			onClick={onToggle}
			className="flex h-5 w-4 shrink-0 items-center justify-center rounded-sm text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
		>
			<UiIcon
				name="arrow-right"
				className={clsx("h-3 w-3 transition-transform motion-reduce:transition-none", open && "rotate-90")}
			/>
		</button>
	);
}

interface FolderTreeProps {
	index: AtlasIndex;
	folderId: string;
	view: AtlasView;
	dispatch: Dispatch<AtlasAction>;
	isOpen: (folderId: string) => boolean;
	onToggle: (folderId: string) => void;
}

/**
 * One folder's contents as a tree, in the same order its blueprint shows them:
 * subfolders first, then files, each A to Z. A folder row opens its blueprint;
 * its arrow only shows or hides what's inside.
 */
export function FolderTree({ index, folderId, view, dispatch, isOpen, onToggle }: Readonly<FolderTreeProps>) {
	const selectedFile = view.selectedId ? index.fileOf(view.selectedId)?.id : undefined;

	return (
		<ul className="ml-3 flex flex-col gap-0.5 border-l border-border py-0.5 pl-1">
			{orderedChildren(index, folderId).map((node) => {
				if (node.kind !== "directory") {
					return (
						<li key={node.id} className="flex pl-4">
							<button
								type="button"
								onClick={() => dispatch({ type: "open", id: node.id })}
								aria-current={selectedFile === node.id ? "true" : undefined}
								className={treeRowClass(selectedFile === node.id)}
							>
								<span className="truncate font-mono text-[11px]">{node.name}</span>
							</button>
						</li>
					);
				}
				const open = isOpen(node.id);
				return (
					<li key={node.id}>
						<div className="flex items-center">
							<TreeToggle open={open} name={node.name} onToggle={() => onToggle(node.id)} />
							<button
								type="button"
								onClick={() => dispatch({ type: "open", id: node.id })}
								aria-current={view.sceneId === node.id ? "true" : undefined}
								className={treeRowClass(view.sceneId === node.id)}
							>
								<UiIcon name="folder" className="h-3.5 w-3.5 shrink-0" />
								<span className="min-w-0 flex-1 truncate">{node.name}</span>
								<span className="tabular-nums text-[10px] text-muted">{index.filesIn(node.id).length}</span>
							</button>
						</div>
						{open ? (
							<FolderTree
								index={index}
								folderId={node.id}
								view={view}
								dispatch={dispatch}
								isOpen={isOpen}
								onToggle={onToggle}
							/>
						) : null}
					</li>
				);
			})}
		</ul>
	);
}
