import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { BodyText, SectionTitle, SmallText } from "@/shared/typography";
import { LabelButton } from "@/shared/ui/LabelButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

interface ImportVoiceModalProps {
	open: boolean;
	dragging: boolean;
	problem: string | null;
	onChoose: () => void;
	onChooseFolder: () => void;
	onClose: () => void;
}

export function ImportVoiceModal({
	open,
	dragging,
	problem,
	onChoose,
	onChooseFolder,
	onClose,
}: Readonly<ImportVoiceModalProps>) {
	const { t } = useTranslation();
	return (
		<BaseModal open={open} onClose={onClose}>
			<div className="w-[480px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-shell border border-border bg-soft shadow-panel">
				<div className="border-b border-border px-6 py-5">
					<SectionTitle className="text-2xl">{t(translation.Settings.VoiceImport)}</SectionTitle>
					<BodyText className="mt-2 text-xs text-muted">{t(translation.Settings.VoiceImportDesc)}</BodyText>
				</div>
				<div className="flex flex-col gap-4 p-6">
					<div
						className={clsx(
							"rounded-2xl border border-dashed px-5 py-10 text-center transition-colors duration-150",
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
					<div className="flex justify-end gap-2">
						<LabelButton label={translation.GlobalTerm.Cancel} onClick={onClose} />
						<LabelButton label={translation.Settings.VoiceChooseFolder} onClick={onChooseFolder} />
						<LabelButton variant="accent" label={translation.Settings.VoiceChooseFiles} onClick={onChoose} />
					</div>
				</div>
			</div>
		</BaseModal>
	);
}
