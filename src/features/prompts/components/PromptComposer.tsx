import clsx from "clsx";
import { useTranslation } from "react-i18next";

import type { PromptPreset } from "@/features/prompts/lib/types";
import { translation } from "@/i18n/translation";
import { CaptionText, SmallText } from "@/shared/typography";
import { TextInput } from "@/shared/ui/form/FormInput";

import type { PromptDraft } from "../hooks/use-prompt-draft";
import { fieldTextarea } from "./form-fields";
import { PresetPills } from "./PresetPills";
import { RequirementsField } from "./RequirementsField";

interface PromptComposerProps {
	draft: PromptDraft;
	presets: PromptPreset[];
	suggestedPresetId: string | null;
	onPatch: (values: Partial<PromptDraft>) => void;
}

function Field({ label, hint, children }: Readonly<{ label: string; hint?: string; children: React.ReactNode }>) {
	return (
		<div className="flex flex-col gap-1.5">
			<SmallText className="font-semibold text-text!">{label}</SmallText>
			{children}
			{hint ? <CaptionText tone="muted">{hint}</CaptionText> : null}
		</div>
	);
}

/** What the user writes: for a person, in their own words. */
export function PromptComposer({ draft, presets, suggestedPresetId, onPatch }: Readonly<PromptComposerProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-1">
			<Field label={t(translation.PromptBuilder.TaskName)}>
				<TextInput
					size="md"
					value={draft.taskName}
					onChange={(event) => onPatch({ taskName: event.target.value })}
					placeholder={t(translation.PromptBuilder.TaskNamePlaceholder)}
				/>
			</Field>

			<Field label={t(translation.PromptBuilder.Description)} hint={t(translation.PromptBuilder.DescriptionHint)}>
				<textarea
					value={draft.description}
					onChange={(event) => onPatch({ description: event.target.value })}
					rows={6}
					placeholder={t(translation.PromptBuilder.DescriptionPlaceholder)}
					className={clsx(fieldTextarea, "resize-none")}
				/>
			</Field>

			<Field label={t(translation.PromptBuilder.Requirements)} hint={t(translation.PromptBuilder.RequirementsHint)}>
				<RequirementsField requirements={draft.requirements} onChange={(requirements) => onPatch({ requirements })} />
			</Field>

			<Field label={t(translation.PromptBuilder.Notes)} hint={t(translation.PromptBuilder.NotesHint)}>
				<textarea
					value={draft.notes}
					onChange={(event) => onPatch({ notes: event.target.value })}
					rows={3}
					placeholder={t(translation.PromptBuilder.NotesPlaceholder)}
					className={clsx(fieldTextarea, "resize-none")}
				/>
			</Field>

			<div className="flex flex-col gap-2 border-t border-border pt-3">
				<SmallText className="font-semibold text-text!">{t(translation.PromptBuilder.Preset)}</SmallText>

				<PresetPills
					presets={presets}
					selectedId={draft.presetId}
					suggestedId={suggestedPresetId}
					onSelect={(id) => onPatch({ presetId: id === draft.presetId ? null : id })}
				/>
			</div>
		</div>
	);
}
