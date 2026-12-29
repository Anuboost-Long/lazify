import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { projectStackIconName } from "@/shared/lib/icon-map";
import type { ImportedTemplateOption } from "@/shared/types/lazify";
import { LabelButton } from "@/shared/ui/LabelButton";

import { SourceOptionRow } from "./SourceOptionRow";

interface ImportedTemplatePickerProps {
	templates: ImportedTemplateOption[];
	onSelect: (templateId: string) => void;
	onOpenTemplates: () => void;
}

export function ImportedTemplatePicker({
	templates,
	onSelect,
	onOpenTemplates,
}: Readonly<ImportedTemplatePickerProps>) {
	const { t } = useTranslation();

	if (templates.length === 0) {
		return (
			<div
				className={clsx(
					"flex flex-col items-start gap-3",
					"rounded-xl",
					"border bg-soft/50 border-border",
					"px-5 py-6",
				)}
			>
				<p className="max-w-prose text-sm text-muted">{t(translation.InitProject.NoTemplatesSaved)}</p>
				<LabelButton
					label={translation.InitProject.OpenTemplates}
					variant="accent"
					onClick={onOpenTemplates}
					className="min-h-9 pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-accent"
				/>
			</div>
		);
	}

	return (
		<ul className={clsx("overflow-hidden rounded-xl", "bg-soft/50", "border border-border", "divide-y divide-border")}>
			{templates.map((template) => (
				<SourceOptionRow
					key={template.id}
					icon={projectStackIconName(template.stack)}
					title={template.name}
					description={template.description || template.sourceProjectPath}
					onSelect={() => onSelect(template.id)}
				/>
			))}
		</ul>
	);
}
