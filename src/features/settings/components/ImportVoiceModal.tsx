import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { BodyText, SectionTitle, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { SETTINGS_ACTION } from "./settings-layout";

interface ImportVoiceModalProps {
	open: boolean;
	dragging: boolean;
	importing: boolean;
	problem: string | null;
	onChoose: () => void;
	onChooseFolder: () => void;
	onClose: () => void;
}

export function ImportVoiceModal({
	open,
	dragging,
	importing,
	problem,
	onChoose,
	onChooseFolder,
	onClose,
}: Readonly<ImportVoiceModalProps>) {
	const { t } = useTranslation();
	return (
		<BaseModal open={open} onClose={onClose}>
			<div className="w-[480px] max-w-[calc(100vw-2rem)] max-h-[90vh] overflow-auto rounded-xl border border-border bg-soft shadow-panel">
				<div className="border-b border-border px-6 py-5">
					<SectionTitle className="text-2xl">{t(translation.Settings.VoiceImport)}</SectionTitle>
					<BodyText className="mt-2 text-xs text-muted">{t(translation.Settings.VoiceImportDesc)}</BodyText>
				</div>
				<div className="flex flex-col gap-4 p-6">
					<div
						className={clsx(
							"rounded-lg border border-dashed px-4 py-5 text-left motion-safe:transition-colors duration-150",
							dragging ? "border-accent bg-accent/8" : "border-border",
						)}
					>
						<SmallText tone={dragging ? "accent" : undefined}>
							{t(dragging ? translation.Settings.VoiceDropRelease : translation.Settings.VoiceDropHint)}
						</SmallText>
					</div>
					{problem ? (
						<SmallText role="alert" tone="error">
							{problem}
						</SmallText>
					) : null}
					<div className="flex flex-wrap justify-end gap-2">
						<LabelButton className={SETTINGS_ACTION} label={translation.GlobalTerm.Cancel} onClick={onClose} />
						<LabelButton
							className={SETTINGS_ACTION}
							label={translation.Settings.VoiceChooseFolder}
							disabled={importing}
							onClick={onChooseFolder}
						/>
						<LabelButton
							className={SETTINGS_ACTION}
							variant="accent"
							label={translation.Settings.VoiceChooseFiles}
							disabled={importing}
							onClick={onChoose}
						/>
					</div>
				</div>
			</div>
		</BaseModal>
	);
}
