import clsx from "clsx";
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { getImportedTemplatePresentation } from "@/shared/lib/imported-template-presentations";
import type { ImportedTemplateOption } from "@/shared/types/lazify";
import { BodyText, CaptionText, CardTitle, MonoText, OverlineText, PillText } from "@/shared/typography";
import { SelectionRail } from "@/shared/ui/card/SelectionRail";
import DevIcon from "@/shared/ui/icons/DevIcon";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { Tooltip } from "@/shared/ui/Tooltip";

interface ImportedTemplateCardProps {
	template: ImportedTemplateOption;
	active: boolean;
	isDeleting?: boolean;
	disabled?: boolean;
	onSelect: (templateId: string) => void;
	onDelete?: (event: MouseEvent, templateId: string, templateName: string) => void;
}

export function ImportedTemplateCard({
	template,
	active,
	isDeleting = false,
	disabled = false,
	onSelect,
	onDelete,
}: ImportedTemplateCardProps) {
	const { t } = useTranslation();
	const presentation = getImportedTemplatePresentation(template.stack);

	return (
		<article className="relative min-w-0 overflow-hidden rounded-xl border border-border bg-soft/50 text-left">
			{active ? <SelectionRail /> : null}

			<button
				type="button"
				disabled={disabled}
				onClick={() => onSelect(template.id)}
				aria-label={`${t(translation.GlobalTerm.Open)} ${template.name}`}
				className="block w-full p-4 text-left enabled:hover:bg-text/4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
			>
				<div className={clsx("flex items-start gap-3", onDelete && "pr-10 pointer-coarse:pr-12")}>
					<DevIcon name={presentation.iconName} className="shrink-0 text-2xl" title={template.name} />

					<div className="min-w-0 flex-1">
						<div className="flex flex-wrap items-center gap-2">
							<PillText>{presentation.badge}</PillText>
							{active ? (
								<PillText tone="text" className="font-semibold!">
									{t(translation.TemplateCard.Selected)}
								</PillText>
							) : null}
						</div>
						<CardTitle title={template.name} className="mt-1 truncate text-base!">
							{template.name}
						</CardTitle>
						<BodyText tone="muted" className="mt-1 line-clamp-2 min-h-10 text-sm leading-5">
							{template.description}
						</BodyText>
					</div>
				</div>

				<div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3">
					<CaptionText as="span" className="tabular-nums">
						{t(translation.TemplateCard.FilesCount, { count: template.fileCount })}
					</CaptionText>
					<CaptionText as="span" className="tabular-nums">
						{new Date(template.savedAt).toLocaleDateString()}
					</CaptionText>
					<span className="flex min-w-0 flex-auto basis-24 items-center justify-end gap-2 text-muted">
						<OverlineText as="span" tone="muted" className="sr-only">
							{t(translation.TemplateCard.Source)}
						</OverlineText>
						<MonoText as="span" title={template.sourceProjectPath} className="truncate">
							{template.sourceProjectPath}
						</MonoText>
						<UiIcon name="arrow-right" className="h-4 w-4 shrink-0" />
					</span>
				</div>
			</button>

			{onDelete ? (
				<Tooltip content={t(translation.TemplateCard.Delete)} side="top">
					<button
						type="button"
						disabled={isDeleting || disabled}
						onClick={(event) => onDelete(event, template.id, template.name)}
						aria-label={`${t(translation.TemplateCard.Delete)} ${template.name}`}
						className={clsx(
							"absolute right-3 top-3 z-10 flex size-8 items-center justify-center rounded-md pointer-coarse:size-11",
							"text-muted enabled:hover:bg-error/10 enabled:hover:text-error disabled:cursor-not-allowed disabled:opacity-60",
							"focus-visible:outline-2 focus-visible:outline-accent",
						)}
					>
						{isDeleting ? (
							<UiIcon name="refresh-circle" className="h-3.5 w-3.5 motion-safe:animate-spin" />
						) : (
							<UiIcon name="trash" className="h-3.5 w-3.5" />
						)}
					</button>
				</Tooltip>
			) : null}
		</article>
	);
}
