import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { initLabels } from "@/features/init/labels";
import { translation } from "@/i18n/translation";
import type { ImportedTemplateOption, TemplateOption } from "@/shared/types/lazify";
import { BodyText, SectionTitle } from "@/shared/typography";
import { DamagedTemplatesNotice } from "@/shared/ui/DamagedTemplatesNotice";

import { ImportedTemplatePicker } from "../components/ImportedTemplatePicker";
import { SourceOptionRow } from "../components/SourceOptionRow";
import { stackIconOf } from "../lib/stack-icons";

type SourceMode = "stack" | "imported";

interface InitProjectSelectionPageProps {
	importedTemplateOptions: ImportedTemplateOption[];
	damagedFiles: string[];
	sourceMode: SourceMode;
	templateOptions: TemplateOption[];
	onSelectSourceMode: (value: SourceMode) => void;
	onSelectTemplate: (templateId: string) => void;
	onSelectImportedTemplate: (templateId: string) => void;
	onOpenTemplates: () => void;
}

/** Two native radios, so arrow keys move between them and the pair is announced as one choice. */
function SourceModeSwitch({
	value,
	options,
	onChange,
}: Readonly<{
	value: SourceMode;
	options: { value: SourceMode; label: string }[];
	onChange: (value: SourceMode) => void;
}>) {
	const { t } = useTranslation();

	return (
		<fieldset className={clsx("inline-flex min-w-0 max-w-full rounded-lg", "bg-soft", "border border-border", "p-0.5")}>
			<legend className="sr-only">{t(translation.InitProject.ChooseSource)}</legend>
			{options.map((option) => (
				<label
					key={option.value}
					className={clsx(
						"relative inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center rounded-md",
						"text-sm font-medium text-muted",
						"px-3",
						"motion-safe:transition-colors duration-150 hover:text-text",
						"has-checked:bg-text/10 has-checked:text-text",
						"has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-accent",
					)}
				>
					<input
						type="radio"
						name="init-source-mode"
						value={option.value}
						checked={value === option.value}
						onChange={() => onChange(option.value)}
						className="sr-only"
					/>
					{option.label}
				</label>
			))}
		</fieldset>
	);
}

export function InitProjectSelectionPage({
	importedTemplateOptions,
	damagedFiles,
	sourceMode,
	templateOptions,
	onSelectSourceMode,
	onSelectTemplate,
	onSelectImportedTemplate,
	onOpenTemplates,
}: Readonly<InitProjectSelectionPageProps>) {
	const { t, i18n } = useTranslation();
	const copy = initLabels(i18n.resolvedLanguage);

	return (
		<div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<SectionTitle>{t(translation.InitProject.ChooseSource)}</SectionTitle>
				<SourceModeSwitch
					value={sourceMode}
					options={[
						{ value: "stack", label: t(translation.WorkflowForm.Stack) },
						{ value: "imported", label: t(translation.WorkflowForm.ImportedTemplateLabel) },
					]}
					onChange={onSelectSourceMode}
				/>
			</div>

			{sourceMode === "stack" ? (
				<ul
					className={clsx("overflow-hidden rounded-xl", "bg-soft/50", "border border-border", "divide-y divide-border")}
				>
					{templateOptions.length === 0 && (
						<li className="p-4">
							<BodyText tone="muted">{copy.empty}</BodyText>
						</li>
					)}
					{templateOptions.map((template) => (
						<SourceOptionRow
							key={template.id}
							icon={stackIconOf(template.id)}
							title={template.label}
							description={template.description}
							onSelect={() => onSelectTemplate(template.id)}
						/>
					))}
				</ul>
			) : (
				<>
					<DamagedTemplatesNotice files={damagedFiles} />
					<ImportedTemplatePicker
						templates={importedTemplateOptions}
						onSelect={onSelectImportedTemplate}
						onOpenTemplates={onOpenTemplates}
					/>
				</>
			)}
		</div>
	);
}
