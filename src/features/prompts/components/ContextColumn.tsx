import { useTranslation } from "react-i18next";

import type { ContextEntry, ContextScope } from "@/features/prompts/lib/types";
import { translation } from "@/i18n/translation";
import { CaptionText, SmallText, CardTitle } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { groupByPack } from "../lib/group-context";
import { ContextEntryRow } from "./ContextEntryRow";
import { usePromptLabels } from "./labels";

const BUILTIN_PREFIX = "ctx-builtin-";

interface ContextColumnProps {
	scope: ContextScope;
	title: string;
	subtitle: string;
	entries: ContextEntry[];
	presetNames: Record<string, string>;
	disabled?: boolean;
	onAdd: () => void;
	onEdit: (entry: ContextEntry) => void;
	onToggle: (id: string, isActive: boolean) => void;
	onTogglePack: (pack: string, isActive: boolean) => void;
	onDelete: (id: string) => void;
}

/** One scope's context: what it holds, and how much of it is switched on. */
export function ContextColumn({
	scope,
	title,
	subtitle,
	entries,
	presetNames,
	disabled = false,
	onAdd,
	onEdit,
	onToggle,
	onTogglePack,
	onDelete,
}: Readonly<ContextColumnProps>) {
	const { t } = useTranslation();
	const labels = usePromptLabels();
	const packs = groupByPack(entries);
	const active = entries.filter((entry) => entry.isActive).length;

	return (
		<section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
			<header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<UiIcon name={scope === "global" ? "globe" : "folder"} className="h-3.5 w-3.5 shrink-0 text-muted" />
						<CardTitle title={title} className="truncate">
							{title}
						</CardTitle>
						<CaptionText tone="muted">
							{t(translation.PromptBuilder.ActiveCount, { active, total: entries.length })}
						</CaptionText>
					</div>
					<CaptionText tone="muted" className="mt-0.5 block leading-5">
						{subtitle}
					</CaptionText>
				</div>

				<LabelButton
					className="pointer-coarse:min-h-11"
					label={translation.PromptBuilder.AddEntry}
					disabled={disabled}
					onClick={onAdd}
				/>
			</header>

			<div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
				{packs.map((pack) => (
					<div key={pack.name} className="mb-3">
						<div className="flex items-center justify-between gap-2 px-2 py-1">
							<SmallText
								title={pack.name || t(translation.PromptBuilder.PackUngrouped)}
								className="truncate font-semibold text-text!"
							>
								{pack.name || t(translation.PromptBuilder.PackUngrouped)}
							</SmallText>

							{pack.name ? (
								<LabelButton
									className="pointer-coarse:min-h-11"
									label={pack.allActive ? translation.PromptBuilder.PackDisable : translation.PromptBuilder.PackEnable}
									onClick={() => onTogglePack(pack.name, !pack.allActive)}
								/>
							) : null}
						</div>

						{pack.entries.map((entry) => (
							<ContextEntryRow
								key={entry.id}
								entry={entry}
								deletable={!entry.id.startsWith(BUILTIN_PREFIX)}
								presetNames={presetNames}
								onToggle={(isActive) => onToggle(entry.id, isActive)}
								onEdit={() => onEdit(entry)}
								onDelete={() => onDelete(entry.id)}
							/>
						))}
					</div>
				))}

				{entries.length === 0 ? (
					<CaptionText tone="muted" className="block px-2 py-3 leading-6">
						{disabled ? t(translation.Tasks.SyncFirst) : labels.empty}
					</CaptionText>
				) : null}
			</div>
		</section>
	);
}
