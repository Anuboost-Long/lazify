import clsx from "clsx";

import { translation } from "@/i18n/translation";
import type { GitStatusEntry } from "@/shared/types/lazify";
import { MonoText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { getFileVisual, ROW_HEIGHT } from "@/shared/ui/project-tree/core/project-tree-visuals";
import { Tooltip } from "@/shared/ui/Tooltip";

import { RowAction } from "./RowAction";
import { isStaged, statusChar, statusToneClass } from "./status-visual";

interface GitStatusRowProps {
	entry: GitStatusEntry;
	name: string;
	directory?: string;
	depth: number;
	selected: boolean;
	group: "staged" | "unstaged";
	onSelect: (entry: GitStatusEntry) => void;
	onStage: (entry: GitStatusEntry) => void;
	onUnstage: (entry: GitStatusEntry) => void;
	onDiscard: (entry: GitStatusEntry) => void;
}

export function GitStatusRow({
	entry,
	name,
	directory,
	depth,
	selected,
	group,
	onSelect,
	onStage,
	onUnstage,
	onDiscard,
}: Readonly<GitStatusRowProps>) {
	const visual = getFileVisual(name);

	return (
		<div
			style={{ height: ROW_HEIGHT }}
			className={clsx(
				"group/row flex w-full items-center gap-2 pr-3 transition-colors duration-100",
				selected ? "bg-accent/15 text-text" : "text-text/80 hover:bg-text/3 hover:text-text",
			)}
		>
			<Tooltip content={entry.path} side="top">
				<button
					type="button"
					onClick={() => onSelect(entry)}
					style={{ paddingLeft: `min(${12 + depth * 18}px, 25%)` }}
					className="flex h-full min-w-0 flex-1 items-center gap-2 text-left"
				>
					<UiIcon name={visual.icon} className={clsx("size-3.5 shrink-0", visual.color)} />

					<MonoText as="span" title={name} className="min-w-0 truncate text-sm">
						{name}
					</MonoText>

					{directory ? (
						<MonoText as="span" title={directory} className="min-w-0 flex-1 basis-0 truncate text-xs text-muted">
							{directory}
						</MonoText>
					) : (
						<span className="flex-1" />
					)}
				</button>
			</Tooltip>

			<MonoText
				as="span"
				className={clsx(
					"order-last inline-flex min-w-3 shrink-0 items-center justify-end gap-1 text-xs font-semibold",
					statusToneClass(entry),
				)}
			>
				{isStaged(entry) && group === "unstaged" ? (
					<span aria-hidden title="Staged" className="size-1.5 rounded-full bg-accent" />
				) : null}
				{group === "staged" ? entry.stagedStatus.trim() : statusChar(entry)}
			</MonoText>

			<div className="hidden shrink-0 items-center gap-0.5 group-hover/row:flex group-focus-within/row:flex [@media(hover:none)]:flex">
				{group === "unstaged" ? (
					<>
						<RowAction
							icon="trash"
							label={translation.GitStatus.Discard}
							destructive
							onClick={() => onDiscard(entry)}
						/>
						<RowAction icon="plus" label={translation.GitStatus.Stage} onClick={() => onStage(entry)} />
					</>
				) : (
					<RowAction icon="arrow-left" label={translation.GitStatus.Unstage} onClick={() => onUnstage(entry)} />
				)}
			</div>
		</div>
	);
}
