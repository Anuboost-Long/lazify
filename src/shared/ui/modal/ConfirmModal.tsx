import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { BodyText, SectionTitle } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { BaseModal } from "./BaseModal";

interface ConfirmModalProps {
	open: boolean;
	title: string;
	description?: string;
	/** Defaults to the generic "Confirm"; pass a verb that names the action. */
	confirmLabel?: string;
	/** Red confirm button for anything that destroys work. */
	destructive?: boolean;
	onConfirm: () => void;
	onCancel: () => void;
}

/** Small yes/no gate for actions that cannot be undone. */
export function ConfirmModal({
	open,
	title,
	description,
	confirmLabel,
	destructive = false,
	onConfirm,
	onCancel,
}: Readonly<ConfirmModalProps>) {
	const { t } = useTranslation();

	return (
		<BaseModal open={open} onClose={onCancel}>
			<div className="w-[380px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-soft shadow-lg">
				<div className="flex items-start gap-3 px-5 pt-5">
					{destructive ? <UiIcon name="warning-triangle" className="mt-1 h-5 w-5 shrink-0 text-error" /> : null}
					<div className="min-w-0 wrap-anywhere">
						<SectionTitle className="text-lg!">{title}</SectionTitle>
						{description ? (
							<BodyText tone="muted" className="mt-1">
								{description}
							</BodyText>
						) : null}
					</div>
				</div>

				<div className="flex flex-wrap justify-end gap-2 px-5 pb-5 pt-5">
					<button
						type="button"
						onClick={onCancel}
						className={clsx(
							"min-h-10 pointer-coarse:min-h-11 rounded-lg border border-border bg-bg px-4 py-2 text-sm text-muted",
							"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-safe:transition-colors motion-safe:duration-150 hover:border-accent/30 hover:text-text",
						)}
					>
						{t(translation.GlobalTerm.Cancel)}
					</button>
					<button
						type="button"
						onClick={onConfirm}
						className={clsx(
							"min-h-10 pointer-coarse:min-h-11 rounded-lg px-4 py-2 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-safe:transition-colors motion-safe:duration-150",
							destructive ? "bg-rose-700 hover:bg-rose-800" : "bg-accent hover:opacity-90",
						)}
					>
						{confirmLabel ?? t(translation.GlobalTerm.Confirm)}
					</button>
				</div>
			</div>
		</BaseModal>
	);
}
