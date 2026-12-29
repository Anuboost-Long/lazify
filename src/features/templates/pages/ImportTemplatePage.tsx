import { startTransition, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { PageCrumb } from "@/app/components/PageChrome";
import { DetectionSummary } from "@/features/templates/components/DetectionSummary";
import { useTemplateLabels } from "@/features/templates/labels";
import { translation } from "@/i18n/translation";
import { errorMessage as reasonOf } from "@/platform/error-message";
import { useLazifyStore } from "@/shared/hooks/use-lazify-store";
import type { ImportedProjectIndexResult } from "@/shared/types/lazify";
import { BodyText, MonoText, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";
import { ImportedProjectTreePanel } from "@/shared/ui/project-tree/adapters/imported-project/ImportedProjectTreePanel";

interface ImportTemplatePageProps {
	onBack: () => void;
	onTemplateSaved: (templateId: string) => Promise<void>;
}

export function ImportTemplatePage({ onBack, onTemplateSaved }: Readonly<ImportTemplatePageProps>) {
	const { t } = useTranslation();
	const labels = useTemplateLabels();
	const { refreshImportedTemplates } = useLazifyStore();
	const [busy, setBusy] = useState(false);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [scanResult, setScanResult] = useState<ImportedProjectIndexResult | null>(null);

	const choosingRef = useRef(false);
	const openRef = useRef(true);

	useEffect(() => {
		openRef.current = true;
		return () => {
			openRef.current = false;
		};
	}, []);

	const handleChooseFolder = async () => {
		if (choosingRef.current) return;
		choosingRef.current = true;

		try {
			setErrorMessage(null);
			const selectedPath = await globalThis.lazify.selectDirectory();

			if (!selectedPath) {
				return;
			}

			setBusy(true);
			const result = await globalThis.lazify.importProjectIndexFromDirectory(selectedPath);
			startTransition(() => {
				setScanResult(result);
			});
		} catch (error) {
			setErrorMessage(reasonOf(error, t(translation.ImportProject.ImportError)));
		} finally {
			choosingRef.current = false;
			setBusy(false);
		}
	};

	const handleRescan = async () => {
		if (!scanResult?.projectPath || choosingRef.current) {
			return;
		}

		try {
			setErrorMessage(null);
			setBusy(true);
			const result = await globalThis.lazify.importProjectIndexFromDirectory(scanResult.projectPath);
			startTransition(() => {
				setScanResult(result);
			});
		} catch (error) {
			setErrorMessage(reasonOf(error, t(translation.ImportProject.RescanError)));
		} finally {
			setBusy(false);
		}
	};

	const handleSaveTemplate = async (includedRelativePaths: string[], providedName: string, selectedStack: string) => {
		if (!scanResult) {
			return;
		}

		if (!selectedStack) {
			setErrorMessage(t(translation.ProjectTree.SelectStackWarning));
			return;
		}

		try {
			setErrorMessage(null);
			const template = await globalThis.lazify.saveImportedTemplate(
				scanResult.projectPath,
				includedRelativePaths,
				providedName,
				selectedStack,
			);
			// The template is on disk by now: reporting a failed refresh as a failed save would invite a duplicate.
			await refreshImportedTemplates().catch(() => undefined);
			if (openRef.current) await onTemplateSaved(template.id);
		} catch (error) {
			setErrorMessage(reasonOf(error, t(translation.ImportProject.SaveError)));
		}
	};

	let folderButtonLabel: string;

	if (busy) {
		folderButtonLabel = translation.GlobalTerm.Scanning;
	} else if (scanResult) {
		folderButtonLabel = translation.ImportProject.ChooseAnother;
	} else {
		folderButtonLabel = translation.ImportProject.ChooseFolder;
	}

	return (
		<div className="flex min-w-0 flex-col gap-4">
			<PageCrumb onBack={onBack}>
				<span className="text-xs text-muted/50">/</span>
				<span className="text-xs font-medium text-text">{t(translation.Templates.ImportProject)}</span>
			</PageCrumb>

			<section className="@container divide-y divide-border rounded-xl border border-border bg-soft/50 wrap-anywhere">
				<div className="flex flex-wrap items-center gap-4 p-4">
					<div className="min-w-0 flex-[1_1_18rem]">
						<BodyText className="font-semibold">{t(translation.ImportProject.ProjectFolder)}</BodyText>
						{scanResult ? (
							<MonoText className="mt-1 truncate" title={scanResult.projectPath}>
								{scanResult.projectPath}
							</MonoText>
						) : (
							<BodyText tone="muted" className="mt-1">
								{labels.scan}
							</BodyText>
						)}
						<SmallText className="mt-1">{t(translation.ImportProject.SkipNotice)}</SmallText>
					</div>
					<div className="flex flex-wrap gap-2">
						<LabelButton
							label={folderButtonLabel}
							variant={scanResult ? "default" : "accent"}
							disabled={busy}
							onClick={() => void handleChooseFolder()}
							className="min-h-9 pointer-coarse:min-h-11"
						/>
						{scanResult ? (
							<LabelButton
								label={translation.GlobalTerm.Rescan}
								disabled={busy}
								onClick={() => void handleRescan()}
								className="min-h-9 pointer-coarse:min-h-11"
							/>
						) : null}
					</div>
				</div>
				{errorMessage ? (
					<BodyText role="alert" tone="error" className="px-4 py-3">
						{errorMessage}
					</BodyText>
				) : null}
				{scanResult ? <DetectionSummary stackDetection={scanResult.stackDetection} /> : null}
			</section>

			{scanResult ? (
				<>
					<BodyText>{labels.review}</BodyText>
					<div className="h-[720px] min-h-[560px] max-h-[calc(100vh-5rem)]">
						<ImportedProjectTreePanel
							busy={busy}
							editable
							initialConfirmedStack=""
							onSaveTemplate={handleSaveTemplate}
							projectName={scanResult.projectName}
							projectPath={scanResult.projectPath}
							tree={scanResult.tree}
						/>
					</div>
				</>
			) : null}
		</div>
	);
}
