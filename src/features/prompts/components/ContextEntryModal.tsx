import clsx from "clsx";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
	contextType,
	renderContext,
	type ContextField,
	type ContextPayload,
	type ContextTypeId,
} from "@/features/prompts/lib/context-types";
import type { ContextEntry, ContextEntryInput, ContextScope, PromptPreset } from "@/features/prompts/lib/types";
import { translation } from "@/i18n/translation";
import { CaptionText, SectionTitle, SmallText } from "@/shared/typography";
import { TextInput } from "@/shared/ui/form/FormInput";
import { SelectInput } from "@/shared/ui/form/SelectInput";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { CONTEXT_CATEGORIES } from "../lib/context-categories";
import { ContextTypePicker } from "./ContextTypePicker";
import { fieldTextarea } from "./form-fields";
import { usePromptLabels } from "./labels";

interface ContextEntryModalProps {
	open: boolean;
	scope: ContextScope;
	scopeKey: string;
	existing: ContextEntry | null;
	presets: PromptPreset[];
	onSave: (input: ContextEntryInput) => Promise<void>;
	onClose: () => void;
}

interface FieldControlProps {
	field: ContextField;
	/** Undefined until the user has typed into it, which a select leans on. */
	value: string | undefined;
	onChange: (value: string) => void;
}

/** The one input a field asks for: a picker, a paragraph, or a single line. */
function FieldControl({ field, value, onChange }: Readonly<FieldControlProps>) {
	const { t } = useTranslation();

	if (field.kind === "select") {
		return (
			<SelectInput
				size="md"
				aria-label={t(field.label)}
				value={value ?? field.options?.[0] ?? ""}
				onChange={onChange}
				options={(field.options ?? []).map((option) => ({ value: option, label: option }))}
			/>
		);
	}

	if (field.kind === "textarea") {
		return (
			<textarea
				autoFocus
				value={value ?? ""}
				onChange={(event) => onChange(event.target.value)}
				placeholder={t(field.placeholder)}
				className={fieldTextarea}
			/>
		);
	}

	return (
		<TextInput
			size="md"
			value={value ?? ""}
			onChange={(event) => onChange(event.target.value)}
			placeholder={t(field.placeholder)}
		/>
	);
}

export function ContextEntryModal(props: Readonly<ContextEntryModalProps>) {
	return (
		<BaseModal open={props.open} onClose={props.onClose}>
			{props.open ? <ContextEntryCard {...props} /> : null}
		</BaseModal>
	);
}

function ContextEntryCard({ scope, scopeKey, existing, presets, onSave, onClose }: Readonly<ContextEntryModalProps>) {
	const { t } = useTranslation();

	const [type, setType] = useState<ContextTypeId>(existing?.type ?? "rule");
	const [payload, setPayload] = useState<ContextPayload>(existing?.payload ?? {});
	const [category, setCategory] = useState(existing?.category ?? "Coding Rules");
	const [appliesTo, setAppliesTo] = useState<string[]>(existing?.appliesTo ?? []);

	const labels = usePromptLabels();
	const [saving, setSaving] = useState(false);
	const definition = contextType(type);
	// A picker shows its first option before it is touched, so that option counts as chosen.
	const written = useMemo<ContextPayload>(
		() =>
			Object.fromEntries(
				definition.fields
					.map((field) => [field.name, payload[field.name] ?? field.options?.[0] ?? ""])
					.filter(([, value]) => value.trim()),
			),
		[definition, payload],
	);
	const preview = useMemo(() => renderContext(type, written), [type, written]);
	const complete = definition.fields.filter((field) => field.required).every((field) => written[field.name]);

	const set = (name: string, value: string) => setPayload((current) => ({ ...current, [name]: value }));

	const save = async () => {
		setSaving(true);
		await onSave({
			scope,
			scopeKey,
			type,
			category,
			payload: written,
			// A preset deleted since can't be shown here, so it can't be unpicked either.
			appliesTo: presets.length > 0 ? appliesTo.filter((id) => presets.some((preset) => preset.id === id)) : appliesTo,
			pack: existing?.pack ?? "",
			isActive: existing?.isActive ?? true,
			sortOrder: existing?.sortOrder ?? 0,
		});
		setSaving(false);
	};

	return (
		<div
			className={clsx(
				"flex max-h-[88vh] w-[min(720px,92vw)] flex-col overflow-hidden",
				"rounded-xl border border-border bg-bg shadow-lg",
			)}
		>
			<header className="flex items-center justify-between gap-3 border-b border-border px-4 sm:px-6 py-4">
				<div>
					<SectionTitle>
						{t(existing ? translation.PromptBuilder.EditEntry : translation.PromptBuilder.AddEntry)}
					</SectionTitle>
					<CaptionText tone="muted">{labels.entryHint}</CaptionText>
				</div>

				<IconButton
					icon="xmark"
					onClick={onClose}
					aria-label={t(translation.GlobalTerm.Close)}
					className="size-8 shrink-0 pointer-coarse:size-11"
				/>
			</header>

			<div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 sm:px-6 py-5">
				<section className="flex flex-col gap-2">
					<SmallText className="font-semibold text-text!">{t(translation.PromptBuilder.ContextType)}</SmallText>
					<ContextTypePicker selected={type} onSelect={setType} />
				</section>

				<section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
					{definition.fields.map((field) => (
						<div
							key={field.name}
							className={clsx("flex flex-col gap-1.5", field.kind === "textarea" && "sm:col-span-2")}
						>
							<SmallText className="font-semibold text-text!">
								{t(field.label)}
								{field.required && " *"}
							</SmallText>

							<FieldControl field={field} value={payload[field.name]} onChange={(next) => set(field.name, next)} />
						</div>
					))}
				</section>

				<section className="flex flex-col gap-1.5">
					<SmallText className="font-semibold text-text!">{t(translation.PromptBuilder.EntryPreview)}</SmallText>
					<div className="border-l-2 border-border pl-3 wrap-anywhere">
						<SmallText className={clsx("block leading-6", preview && "font-mono text-text!")}>
							{preview ? `- ${preview}` : t(translation.PromptBuilder.PreviewPending)}
						</SmallText>
					</div>
				</section>

				<section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
					<div className="flex flex-col gap-1.5">
						<SmallText className="font-semibold text-text!">{t(translation.PromptBuilder.Category)}</SmallText>
						<SelectInput
							size="md"
							aria-label={t(translation.PromptBuilder.Category)}
							value={category}
							onChange={setCategory}
							options={CONTEXT_CATEGORIES.map((option) => ({ value: option, label: option }))}
						/>
					</div>

					<div className="flex flex-col gap-1.5 sm:col-span-2">
						<SmallText className="font-semibold text-text!">{t(translation.PromptBuilder.AppliesTo)}</SmallText>
						<CaptionText tone="muted">{t(translation.PromptBuilder.AppliesToHint)}</CaptionText>

						<div className="flex flex-wrap gap-1.5 pt-1">
							{presets.map((preset) => {
								const on = appliesTo.includes(preset.id);

								return (
									<button
										key={preset.id}
										title={preset.name}
										aria-pressed={on}
										type="button"
										onClick={() =>
											setAppliesTo((current) =>
												on ? current.filter((id) => id !== preset.id) : [...current, preset.id],
											)
										}
										className={clsx(
											"flex max-w-full items-center gap-1.5 rounded-md min-h-8 px-2.5 pointer-coarse:min-h-11 focus-visible:outline-accent",
											on ? "bg-accent/10 font-semibold" : "bg-text/4 hover:bg-text/8",
										)}
									>
										{on && <UiIcon name="check-circle" className="size-3 shrink-0" />}
										<SmallText className="truncate text-text!">{preset.name}</SmallText>
									</button>
								);
							})}
						</div>
					</div>
				</section>
			</div>

			<footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 sm:px-6 py-4">
				{!complete && (
					<CaptionText className="mr-auto wrap-anywhere">
						{labels.missing}
						{" · "}
						{definition.fields
							.filter((field) => field.required && !written[field.name])
							.map((field) => t(field.label))
							.join(", ")}
					</CaptionText>
				)}
				<LabelButton className="pointer-coarse:min-h-11" label={translation.GlobalTerm.Cancel} onClick={onClose} />
				<LabelButton
					className="pointer-coarse:min-h-11"
					label={translation.GlobalTerm.Save}
					variant="accent"
					disabled={!complete || saving}
					onClick={() => void save()}
				/>
			</footer>
		</div>
	);
}
