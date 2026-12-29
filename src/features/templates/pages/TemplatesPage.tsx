import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { PageActions, PageCrumb } from "@/app/components/PageChrome";
import { translation } from "@/i18n/translation";
import { errorMessage as reasonOf } from "@/platform/error-message";
import { getImportedTemplatePresentation } from "@/shared/lib/imported-template-presentations";
import type { ImportedTemplateOption } from "@/shared/types/lazify";
import { BodyText, MonoText, SmallText } from "@/shared/typography";
import { DamagedTemplatesNotice } from "@/shared/ui/DamagedTemplatesNotice";
import { SearchInput } from "@/shared/ui/form/SearchInput";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";
import { ConfirmModal } from "@/shared/ui/modal/ConfirmModal";
import { Toast } from "@/shared/ui/toast/Toast";

interface TemplatesPageProps {
	importedTemplateOptions: ImportedTemplateOption[];
	damagedFiles: string[];
	onSelectTemplate: (templateId: string) => void;
	onDeleteTemplate: (templateId: string) => Promise<void>;
	onImportProject: () => void;
}

export function TemplatesPage({
	importedTemplateOptions,
	damagedFiles,
	onSelectTemplate,
	onDeleteTemplate,
	onImportProject,
}: Readonly<TemplatesPageProps>) {
	const { t } = useTranslation();
	const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(new Set());
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [statusMessage, setStatusMessage] = useState<string | null>(null);
	const [searchQuery, setSearchQuery] = useState("");
	const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
	const filteredTemplates = useMemo(() => {
		const query = searchQuery.trim().toLowerCase();

		if (!query) return importedTemplateOptions;

		return importedTemplateOptions.filter((template) =>
			[template.name, template.description, template.stack, template.sourceProjectPath].some((value) =>
				value.toLowerCase().includes(query),
			),
		);
	}, [importedTemplateOptions, searchQuery]);

	const handleDeleteFromCard = (event: React.MouseEvent, templateId: string, templateName: string) => {
		event.stopPropagation();
		setPendingDelete({ id: templateId, name: templateName });
	};

	const confirmDelete = async () => {
		if (!pendingDelete) return;
		const { id: templateId, name: templateName } = pendingDelete;
		setPendingDelete(null);

		try {
			setDeletingIds((current) => new Set(current).add(templateId));
			setErrorMessage(null);
			setStatusMessage(null);
			await onDeleteTemplate(templateId);
			setStatusMessage(t(translation.Templates.RemovedSuccess, { name: templateName }));
		} catch (error) {
			setErrorMessage(reasonOf(error, t(translation.Templates.RemoveError)));
		} finally {
			setDeletingIds((current) => new Set([...current].filter((id) => id !== templateId)));
		}
	};

	return (
		<div className="flex flex-col gap-4">
			<PageCrumb>
				<span className="text-xs text-muted/50">/</span>
				<span className="text-xs font-medium text-text">{t(translation.Templates.SavedTemplates)}</span>
			</PageCrumb>

			<PageActions>
				<LabelButton
					label={translation.Templates.ImportProject}
					icon="import"
					variant="accent"
					onClick={onImportProject}
				/>
			</PageActions>

			{errorMessage ? (
				<Toast
					title={t(translation.Templates.RemoveFailed)}
					message={errorMessage}
					onClose={() => setErrorMessage(null)}
				/>
			) : null}
			{statusMessage ? (
				<Toast
					variant="success"
					title={t(translation.Templates.Removed)}
					message={statusMessage}
					onClose={() => setStatusMessage(null)}
				/>
			) : null}

			<DamagedTemplatesNotice files={damagedFiles} />

			{importedTemplateOptions.length === 0 ? (
				<section className="rounded-xl border border-border bg-soft/50 p-5">
					<BodyText tone="muted">{t(translation.Templates.Empty)}</BodyText>
				</section>
			) : (
				<section className="@container divide-y divide-border rounded-xl border border-border bg-soft/50">
					<div className="flex items-center justify-between gap-3 px-4 py-3">
						<SearchInput
							size="md"
							className="min-w-0 flex-1 max-w-md"
							label={t(translation.Templates.SearchPlaceholder)}
							clearLabel={t(translation.Templates.ClearSearch)}
							value={searchQuery}
							onValueChange={setSearchQuery}
						/>
						<SmallText className="shrink-0 tabular-nums" aria-live="polite">
							{filteredTemplates.length}/{importedTemplateOptions.length}
						</SmallText>
					</div>

					{filteredTemplates.map((template) => {
						const deleting = deletingIds.has(template.id);
						const stack = getImportedTemplatePresentation(template.stack).badge;
						return (
							<article key={template.id} className="flex items-center gap-2 pr-3 hover:bg-soft">
								<button
									type="button"
									onClick={() => onSelectTemplate(template.id)}
									aria-label={`${t(translation.GlobalTerm.Open)} ${template.name}`}
									className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_9rem_6rem_7rem]"
								>
									<span className="grid min-w-0 basis-full gap-0.5">
										<BodyText as="span" title={template.name} className="truncate font-semibold">
											{template.name}
										</BodyText>
										{template.description && (
											<SmallText as="span" title={template.description} className="truncate">
												{template.description}
											</SmallText>
										)}
										<MonoText as="span" title={template.sourceProjectPath} className="truncate">
											{template.sourceProjectPath}
										</MonoText>
									</span>
									<SmallText as="span" tone="text" className="truncate" title={stack}>
										{stack}
									</SmallText>
									<SmallText as="span" className="tabular-nums @2xl:text-right">
										{t(translation.TemplateCard.FilesCount, { count: template.fileCount })}
									</SmallText>
									<SmallText as="time" dateTime={template.savedAt} className="tabular-nums @2xl:text-right">
										{new Date(template.savedAt).toLocaleDateString()}
									</SmallText>
								</button>
								<IconButton
									icon={deleting ? "refresh-circle" : "trash"}
									iconClassName={deleting ? "motion-safe:animate-spin" : undefined}
									title={t(translation.TemplateCard.Delete)}
									aria-label={`${t(translation.TemplateCard.Delete)} ${template.name}`}
									aria-busy={deleting}
									disabled={deleting}
									className="size-8 shrink-0 pointer-coarse:size-11 focus-visible:outline-2 focus-visible:outline-accent"
									onClick={(event) => handleDeleteFromCard(event, template.id, template.name)}
								/>
							</article>
						);
					})}
					{filteredTemplates.length === 0 ? (
						<div className="p-4 wrap-anywhere">
							<BodyText className="font-semibold">{t(translation.Templates.NoSearchResults)}</BodyText>
							<SmallText className="mt-1">
								{t(translation.Templates.NoSearchResultsDesc, { query: searchQuery })}
							</SmallText>
						</div>
					) : null}
				</section>
			)}

			<ConfirmModal
				open={pendingDelete !== null}
				title={t(translation.Templates.RemoveTemplate)}
				description={pendingDelete ? t(translation.Templates.RemoveConfirm, { name: pendingDelete.name }) : undefined}
				confirmLabel={t(translation.GlobalTerm.Delete)}
				destructive
				onConfirm={() => void confirmDelete()}
				onCancel={() => setPendingDelete(null)}
			/>
		</div>
	);
}
