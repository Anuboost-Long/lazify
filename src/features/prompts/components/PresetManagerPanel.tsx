import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { PromptPreset, PromptPresetInput } from "@/features/prompts/lib/types";
import { translation } from "@/i18n/translation";
import { CaptionText, CardTitle, SmallText } from "@/shared/typography";
import { TextInput } from "@/shared/ui/form/FormInput";
import { LabelButton } from "@/shared/ui/LabelButton";

import { usePromptPresets } from "../hooks/use-prompt-presets";
import { fieldBase } from "./form-fields";
import { StoredListErrorToast } from "./StoredListErrorToast";

/** What a template may ask for. Shown so nobody has to guess the spelling. */
const VARIABLES = [
	"{{project_name}}",
	"{{task_name}}",
	"{{task_description}}",
	"{{task_requirements}}",
	"{{task_notes}}",
	"{{project_context}}",
	"{{project_rules}}",
	"{{global_rules}}",
];

const EMPTY_FORM: PromptPresetInput = { name: "", description: "", template: "" };
const NEW_PRESET = "new";

const formOf = ({ name, description, template }: PromptPreset): PromptPresetInput => ({ name, description, template });

export function PresetManagerPanel() {
	const { t } = useTranslation();
	const { presets, error, dismissError, create, update, remove } = usePromptPresets();

	const [selectedId, setSelectedId] = useState<string | null>(null);
	// What "New preset" is for: until it is pressed, or a preset is picked, the
	// pane has nothing to edit and says so rather than showing a blank form.
	const [writingNew, setWritingNew] = useState(false);
	// Kept per preset, so looking at another one doesn't throw away what was typed.
	const [unsaved, setUnsaved] = useState<Record<string, PromptPresetInput>>({});
	const [busy, setBusy] = useState(false);

	const selected = presets.find((preset) => preset.id === selectedId) ?? null;
	const readOnly = selected?.isBuiltin ?? false;

	const formId = selected?.id ?? NEW_PRESET;
	const form = unsaved[formId] ?? (selected ? formOf(selected) : EMPTY_FORM);
	const setForm = (next: PromptPresetInput) => setUnsaved((current) => ({ ...current, [formId]: next }));

	const forget = (id: string) =>
		setUnsaved((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)));

	const startNew = () => {
		setSelectedId(null);
		setWritingNew(true);
	};

	const cancelNew = () => {
		forget(NEW_PRESET);
		setWritingNew(false);
	};

	const whileBusy = async (work: () => Promise<void>) => {
		setBusy(true);
		await work();
		setBusy(false);
	};

	const duplicate = async (preset: PromptPreset) => {
		const created = await create({ ...formOf(preset), name: `${preset.name} (copy)` });
		if (created) setSelectedId((current) => (current === preset.id ? created.id : current));
	};

	const save = async () => {
		const saved = selected ? await update(selected.id, form) : await create(form);
		if (!saved) return;

		// Anything typed while this was saving is still unsaved, and now belongs to the saved preset.
		setUnsaved(({ [formId]: typed, ...others }) =>
			typed && typed !== form ? { ...others, [saved.id]: typed } : others,
		);

		if (selected) return;
		setSelectedId((current) => current ?? saved.id);
		setWritingNew(false);
	};

	const removePreset = async (id: string) => {
		if (!(await remove(id))) return;

		forget(id);
		setSelectedId((current) => (current === id ? null : current));
	};

	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden @2xl:flex-row">
			<aside className="flex min-h-0 h-2/5 shrink-0 flex-col overflow-y-auto border-b @2xl:h-auto @2xl:w-64 @2xl:border-b-0 @2xl:border-r border-border">
				<header className="border-b border-border px-5 py-4">
					<CardTitle>{t(translation.PromptBuilder.ManagePresets)}</CardTitle>
				</header>

				<div className="min-h-16 flex-1 overflow-y-auto p-2">
					{presets.map((preset) => (
						<button
							key={preset.id}
							title={preset.name}
							aria-pressed={preset.id === selectedId}
							type="button"
							onClick={() => {
								setSelectedId(preset.id);
								setWritingNew(false);
							}}
							className={clsx(
								"flex w-full items-center justify-between gap-2 rounded-md px-3 py-2.5 text-left focus-visible:outline-accent pointer-coarse:min-h-11",
								preset.id === selectedId ? "bg-accent/10" : "hover:bg-text/4",
							)}
						>
							<SmallText
								className={clsx("min-w-0 truncate", "text-text!", preset.id === selectedId && "font-semibold")}
							>
								{preset.name}
							</SmallText>

							{preset.isBuiltin ? (
								<CaptionText tone="muted" className="shrink-0">
									{t(translation.PromptBuilder.BuiltIn)}
								</CaptionText>
							) : null}
						</button>
					))}
				</div>

				<div className="border-t border-border p-3">
					<LabelButton
						label={translation.PromptBuilder.NewPreset}
						onClick={startNew}
						disabled={busy}
						className="pointer-coarse:min-h-11 w-full justify-center"
						variant={selected || writingNew ? "default" : "accent"}
					/>
				</div>
			</aside>

			{!selected && !writingNew ? (
				<div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-5">
					<SmallText className="font-semibold text-text!">{t(translation.PromptBuilder.NoPresetSelected)}</SmallText>
					<CaptionText tone="muted" className="max-w-sm leading-5">
						{t(translation.PromptBuilder.NoPresetSelectedHint)}
					</CaptionText>
				</div>
			) : (
				<div className="@container/editor flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 @2xl:p-5">
					<div className="grid grid-cols-1 gap-4 @md/editor:grid-cols-2">
						<div className="flex flex-col gap-1.5">
							<SmallText className="font-semibold text-text!">
								{t(translation.PromptBuilder.PresetName)}
								{!readOnly && " *"}
							</SmallText>
							<TextInput
								size="md"
								value={form.name}
								readOnly={readOnly}
								onChange={(event) => setForm({ ...form, name: event.target.value })}
								placeholder={t(translation.PromptBuilder.PresetNamePlaceholder)}
							/>
						</div>

						<div className="flex flex-col gap-1.5">
							<SmallText className="font-semibold text-text!">
								{t(translation.PromptBuilder.PresetDescription)}
							</SmallText>
							<TextInput
								size="md"
								value={form.description}
								readOnly={readOnly}
								onChange={(event) => setForm({ ...form, description: event.target.value })}
								placeholder={t(translation.PromptBuilder.PresetDescriptionPlaceholder)}
							/>
						</div>
					</div>

					<div className="flex min-h-44 flex-1 flex-col gap-1.5">
						<SmallText className="font-semibold text-text!">
							{t(translation.PromptBuilder.Template)}
							{!readOnly && " *"}
						</SmallText>
						<textarea
							value={form.template}
							readOnly={readOnly}
							onChange={(event) => setForm({ ...form, template: event.target.value })}
							spellCheck={false}
							placeholder={t(translation.PromptBuilder.PresetTemplatePlaceholder)}
							className={clsx(fieldBase, "min-h-0! flex-1 resize-none font-mono leading-6")}
						/>
					</div>

					<div className="flex flex-col gap-1.5">
						<SmallText className="font-semibold text-text!">{t(translation.PromptBuilder.Variables)}</SmallText>
						<div className="flex flex-wrap gap-1.5">
							{VARIABLES.map((variable) => (
								<button
									key={variable}
									type="button"
									disabled={readOnly}
									onClick={() => setForm({ ...form, template: `${form.template}${variable}` })}
									className={clsx(
										"rounded-md bg-text/4 px-2 py-1 font-mono text-xs text-muted focus-visible:outline-accent pointer-coarse:min-h-11",
										"enabled:hover:bg-text/8 enabled:hover:text-text",
										"disabled:cursor-not-allowed disabled:opacity-50",
									)}
								>
									{variable}
								</button>
							))}
						</div>
					</div>

					<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
						<CaptionText tone="muted">{readOnly ? t(translation.PromptBuilder.BuiltInReadOnly) : ""}</CaptionText>

						<div className="ml-auto flex flex-wrap items-center gap-2">
							{selected ? (
								<LabelButton
									className="pointer-coarse:min-h-11"
									label={translation.PromptBuilder.Duplicate}
									variant={readOnly ? "accent" : "default"}
									disabled={busy}
									onClick={() => void whileBusy(() => duplicate(selected))}
								/>
							) : null}

							{selected && !readOnly ? (
								<LabelButton
									className="pointer-coarse:min-h-11"
									label={translation.GlobalTerm.Delete}
									variant="error"
									disabled={busy}
									onClick={() => void whileBusy(() => removePreset(selected.id))}
								/>
							) : null}

							{writingNew ? (
								<LabelButton
									className="pointer-coarse:min-h-11"
									label={translation.GlobalTerm.Cancel}
									disabled={busy}
									onClick={cancelNew}
								/>
							) : null}

							<LabelButton
								className="pointer-coarse:min-h-11"
								label={translation.GlobalTerm.Save}
								variant={readOnly ? "default" : "accent"}
								disabled={busy || readOnly || !form.name.trim() || !form.template.trim()}
								onClick={() => void whileBusy(save)}
							/>
						</div>
					</div>
				</div>
			)}

			<StoredListErrorToast error={error} onClose={dismissError} />
		</div>
	);
}
