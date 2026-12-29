import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { renderContext } from "@/features/prompts/lib/context-types";
import type { ContextEntry } from "@/features/prompts/lib/types";
import { translation } from "@/i18n/translation";
import { CaptionText, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";

interface ContextEntryRowProps {
	entry: ContextEntry;
	/** Shipped entries can be switched off but never deleted. */
	deletable: boolean;
	presetNames: Record<string, string>;
	onToggle: (isActive: boolean) => void;
	onEdit: () => void;
	onDelete: () => void;
}

export function ContextEntryRow({
	entry,
	deletable,
	presetNames,
	onToggle,
	onEdit,
	onDelete,
}: Readonly<ContextEntryRowProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex items-start gap-2 border-b border-border/60 px-2 py-2 last:border-0 hover:bg-text/3">
			<button
				type="button"
				role="switch"
				aria-checked={entry.isActive}
				onClick={() => onToggle(!entry.isActive)}
				aria-label={renderContext(entry.type, entry.payload)}
				className={clsx(
					"flex size-7 shrink-0 items-center justify-center rounded-md focus-visible:outline-accent pointer-coarse:size-11",
					entry.isActive ? "text-accent" : "text-muted",
				)}
			>
				<span className="flex h-4 w-7 items-center rounded-full border border-border bg-text/6 px-0.5">
					<span className={clsx("size-3 rounded-full bg-current", entry.isActive && "ml-auto")} />
				</span>
			</button>

			<div className="min-w-0 flex-1">
				<SmallText className={clsx("block pt-1 leading-5 wrap-anywhere", entry.isActive && "text-text!")}>
					{renderContext(entry.type, entry.payload)}
				</SmallText>

				{entry.appliesTo.length > 0 ? (
					<CaptionText tone="muted" className="mt-0.5 block wrap-anywhere">
						{t(translation.PromptBuilder.OnlyFor, {
							presets: entry.appliesTo.map((id) => presetNames[id] ?? id).join(", "),
						})}
					</CaptionText>
				) : null}
			</div>

			<div className="flex shrink-0 items-center gap-0.5">
				<IconButton
					icon="edit"
					onClick={onEdit}
					aria-label={t(translation.GlobalTerm.Rename)}
					className="size-7 pointer-coarse:size-11"
				/>

				{deletable ? (
					<IconButton
						icon="trash"
						onClick={onDelete}
						aria-label={t(translation.GlobalTerm.Delete)}
						className="size-7 pointer-coarse:size-11"
					/>
				) : null}
			</div>
		</div>
	);
}
