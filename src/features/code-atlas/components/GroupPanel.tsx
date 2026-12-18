import type { Dispatch } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { AtlasIndex } from "../lib/atlas-graph";
import type { AtlasAction } from "../lib/atlas-navigation";
import type { BlueprintItem } from "../lib/blueprint-model";
import { itemTitle } from "../lib/floor-title";

const T = translation.CodeAtlas;

/**
 * The inspector for a virtual group at the project root: "More groups", which holds the
 * top-level folders that didn't get an artifact, or the loose files at the root. Everything
 * in it is one click from opening.
 */
export function GroupPanel({
	index,
	item,
	projectName,
	dispatch,
}: Readonly<{ index: AtlasIndex; item: BlueprintItem; projectName: string; dispatch: Dispatch<AtlasAction> }>) {
	const { t } = useTranslation();
	const rows = item.kind === "more" ? item.folderIds : item.fileIds;
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
			<header className="flex flex-col gap-1">
				<div className="flex items-center gap-2">
					<h3 className="min-w-0 flex-1 truncate text-xl font-semibold text-text">{itemTitle(item, projectName, t)}</h3>
					<span className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
						{t(T.CollectionTag)}
					</span>
				</div>
				<p className="text-xs text-muted">{t(item.kind === "more" ? T.GroupedSmallGroups : T.RootFiles)}</p>
				<p className="text-xs text-muted">{t(T.FilesCount, { count: item.fileIds.length })}</p>
			</header>
			<ul className="flex flex-col gap-0.5">
				{rows.map((id) => {
					const node = index.node(id);
					if (!node) return null;
					return (
						<li key={id}>
							<button
								type="button"
								onClick={() => dispatch({ type: "open", id })}
								className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-text hover:bg-text/5 focus-visible:outline-2 focus-visible:outline-accent"
							>
								<UiIcon name={node.kind === "file" ? "page" : "folder"} className="h-3.5 w-3.5 shrink-0 text-muted" />
								<span className="min-w-0 flex-1 truncate">{node.name}</span>
								{node.kind === "directory" ? (
									<span className="shrink-0 tabular-nums text-muted">{index.filesIn(id).length}</span>
								) : null}
							</button>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
