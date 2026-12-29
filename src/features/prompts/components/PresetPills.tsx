import clsx from "clsx";
import { useTranslation } from "react-i18next";

import type { PromptPreset } from "@/features/prompts/lib/types";
import { translation } from "@/i18n/translation";
import { SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { Tooltip } from "@/shared/ui/Tooltip";

interface PresetPillsProps {
	presets: PromptPreset[];
	selectedId: string | null;
	/** What the wording reads like, marked until the user chooses for themselves. */
	suggestedId: string | null;
	onSelect: (id: string) => void;
}

export function PresetPills({ presets, selectedId, suggestedId, onSelect }: Readonly<PresetPillsProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex flex-wrap gap-1.5">
			{presets.map((preset) => {
				const selected = preset.id === selectedId;
				const suggested = !selectedId && preset.id === suggestedId;

				return (
					<Tooltip key={preset.id} content={preset.description} side="bottom">
						<button
							type="button"
							onClick={() => onSelect(preset.id)}
							aria-pressed={selected}
							className={clsx(
								"flex min-h-8 max-w-full items-center gap-1.5 rounded-md px-2.5 focus-visible:outline-accent pointer-coarse:min-h-11",
								selected ? "bg-accent/10 font-semibold" : "bg-text/4 hover:bg-text/8",
							)}
						>
							{selected && <UiIcon name="check-circle" className="size-3 shrink-0" />}
							{suggested ? <UiIcon name="sparks" className="h-3 w-3 text-muted" /> : null}
							<SmallText title={preset.name} className="truncate text-text!">
								{preset.name}
							</SmallText>
						</button>
					</Tooltip>
				);
			})}

			{suggestedId && !selectedId ? (
				<SmallText className="text-muted! self-center pl-1">{t(translation.PromptBuilder.PresetSuggested)}</SmallText>
			) : null}
		</div>
	);
}
