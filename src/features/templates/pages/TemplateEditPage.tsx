import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { PageCrumb } from "@/app/components/PageChrome";
import { TemplateTreeEditor } from "@/features/templates/components/TemplateTreeEditor";
import { useTemplateLabels } from "@/features/templates/labels";
import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { ImportedTemplateSnapshot, ProjectTreeNode as TreeNode } from "@/shared/types/lazify";
import { BodyText, SmallText } from "@/shared/typography";
import { TextInput } from "@/shared/ui/form/FormInput";
import { LabelButton } from "@/shared/ui/LabelButton";
import { ConfirmModal } from "@/shared/ui/modal/ConfirmModal";
import { Toast } from "@/shared/ui/toast/Toast";

interface TemplateEditPageProps {
	template: ImportedTemplateSnapshot | null;
	loadError?: string | null;
	onBack: () => void;
	onSaveTemplate: (
		templateId: string,
		updates: { name?: string | null; tree?: TreeNode[] | null },
	) => Promise<ImportedTemplateSnapshot>;
	onDeleteTemplate: (templateId: string) => Promise<void>;
}

export function TemplateEditPage({
	template,
	loadError = null,
	onBack,
	onSaveTemplate,
	onDeleteTemplate,
}: Readonly<TemplateEditPageProps>) {
	const { t } = useTranslation();
	const labels = useTemplateLabels();
	const [editedName, setEditedName] = useState<string | null>(null);
	const draftName = editedName ?? template?.name ?? "";
	const [draftTree, setDraftTree] = useState<TreeNode[]>([]);
	const [busy, setBusy] = useState(false);
	const [failure, setFailure] = useState<{ title: string; message: string } | null>(null);
	const [statusMessage, setStatusMessage] = useState<string | null>(null);
	const [confirmingDelete, setConfirmingDelete] = useState(false);

	const templateId = template?.id;
	const openRef = useRef(true);

	useEffect(() => {
		openRef.current = true;
		return () => {
			openRef.current = false;
		};
	}, []);

	useEffect(() => {
		setEditedName(null);
		setFailure(null);
		setStatusMessage(null);
	}, [templateId]);

	const handleSave = async () => {
		if (!template) return;

		try {
			setBusy(true);
			setFailure(null);
			setStatusMessage(null);
			const savedTemplate = await onSaveTemplate(template.id, {
				name: draftName,
				tree: draftTree,
			});
			setEditedName((current) => (current === editedName ? null : current));
			setStatusMessage(t(translation.Templates.SavedSuccess, { name: savedTemplate.name }));
		} catch (error) {
			setFailure({
				title: t(translation.Templates.SaveFailed),
				message: errorMessage(error, t(translation.Templates.UpdateError)),
			});
		} finally {
			setBusy(false);
		}
	};

	const handleDelete = async () => {
		if (!template) return;
		setConfirmingDelete(false);

		try {
			setBusy(true);
			setFailure(null);
			await onDeleteTemplate(template.id);
			if (openRef.current) onBack();
		} catch (error) {
			setFailure({
				title: t(translation.Templates.RemoveFailed),
				message: errorMessage(error, t(translation.Templates.RemoveError)),
			});
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="flex min-w-0 flex-col gap-4">
			<PageCrumb onBack={onBack}>
				<span className="text-xs text-muted/50">/</span>
				<span title={template?.name} className="min-w-0 truncate text-xs font-medium text-text">
					{template?.name ?? t(translation.Templates.EditorTitle)}
				</span>
			</PageCrumb>

			{loadError ? (
				<div role="alert" className="rounded-xl border border-border bg-soft/50 p-4 wrap-anywhere">
					<BodyText tone="error">{loadError}</BodyText>
					<SmallText className="mt-1">{labels.retry}</SmallText>
				</div>
			) : null}

			{!template && !loadError ? (
				<BodyText role="status" tone="muted" className="rounded-xl border border-border bg-soft/50 p-4">
					{labels.loading}
				</BodyText>
			) : null}

			{template ? (
				<>
					<section className="rounded-xl border border-border bg-soft/50 p-4" aria-busy={busy}>
						<div className="flex flex-wrap items-end gap-3">
							<label className="min-w-0 flex-[1_1_18rem]">
								<span className="sr-only">{t(translation.Templates.Selected)} </span>
								<BodyText as="span" className="font-semibold">
									{t(translation.Templates.TemplateName)}
								</BodyText>
								<TextInput
									value={draftName}
									onChange={(event) => setEditedName(event.target.value)}
									placeholder={t(translation.Templates.ImportedTemplate)}
									size="md"
									className="mt-2 rounded-lg! pointer-coarse:min-h-11"
								/>
							</label>
							<div className="flex flex-wrap gap-2">
								<LabelButton
									label={translation.Templates.RemoveTemplate}
									disabled={busy}
									onClick={() => setConfirmingDelete(true)}
									className="min-h-10 pointer-coarse:min-h-11"
								/>
								<LabelButton
									label={translation.Templates.SaveChanges}
									variant="accent"
									disabled={busy}
									onClick={() => void handleSave()}
									className="min-h-10 pointer-coarse:min-h-11"
								/>
							</div>
						</div>
						<SmallText className="mt-3">{labels.edit}</SmallText>

						{failure ? (
							<Toast title={failure.title} message={failure.message} onClose={() => setFailure(null)} />
						) : null}
						{statusMessage ? (
							<Toast
								variant="success"
								title={t(translation.GlobalTerm.Saved)}
								message={statusMessage}
								onClose={() => setStatusMessage(null)}
							/>
						) : null}
					</section>

					<div className="h-[720px] min-h-[560px] max-h-[calc(100vh-5rem)]">
						<TemplateTreeEditor
							key={template.id}
							projectName={template.name}
							initialTree={template.tree}
							replaceTreeOnInitialChange
							onTreeChange={setDraftTree}
						/>
					</div>
				</>
			) : null}

			<ConfirmModal
				open={confirmingDelete}
				title={t(translation.Templates.RemoveTemplate)}
				description={template ? t(translation.Templates.RemoveConfirm, { name: template.name }) : undefined}
				confirmLabel={t(translation.GlobalTerm.Delete)}
				destructive
				onConfirm={() => void handleDelete()}
				onCancel={() => setConfirmingDelete(false)}
			/>
		</div>
	);
}
