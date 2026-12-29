import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { runAction } from "@/features/environment/actions";
import { translation } from "@/i18n/translation";
import type { DetectedTool } from "@/shared/types/lazify";
import { BodyText, CardTitle, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { actionStyle } from "./action-style";
import { ActionStatus, CommandPreview } from "./ToolDialogContent";

interface InstallToolModalProps {
	tool: DetectedTool | null;
	open: boolean;
	onClose: () => void;
	onInstalled: (toolName: string) => void;
}

type InstallState = "confirm" | "installing" | "done";

export function InstallToolModal({ tool, open, onClose, onInstalled }: Readonly<InstallToolModalProps>) {
	const { t } = useTranslation();
	const [state, setState] = useState<InstallState>("confirm");
	const [output, setOutput] = useState("");
	const [success, setSuccess] = useState(false);

	useEffect(() => {
		if (open) {
			setState("confirm");
			setOutput("");
			setSuccess(false);
		}
	}, [open]);

	const handleInstall = useCallback(async () => {
		if (!tool) return;
		setState("installing");
		const result = await runAction(() => globalThis.lazify.installTool(tool.name));
		setOutput(result.output);
		setSuccess(result.success);
		setState("done");
		if (result.success) onInstalled(tool.name);
	}, [tool, onInstalled]);

	return (
		<BaseModal
			overlayClassName="motion-reduce:[&_*]:transition-none! motion-reduce:[&_*]:animate-none!"
			open={open}
			onClose={state === "installing" ? undefined : onClose}
			cancellable={state !== "installing"}
		>
			<div className="w-120 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto wrap-anywhere rounded-xl border border-border bg-soft shadow-lg">
				<div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-5">
					<div className="min-w-0">
						<SmallText>{t(translation.InstallToolModal.Title)}</SmallText>
						<CardTitle as="h3" title={tool?.displayName} className="truncate">
							{tool?.displayName}
						</CardTitle>
					</div>
					{state !== "installing" && (
						<IconButton
							icon="xmark"
							title={t(translation.GlobalTerm.Close)}
							className="size-9 shrink-0 rounded-md! pointer-coarse:size-11 focus-visible:outline-2 focus-visible:outline-accent"
							onClick={onClose}
						/>
					)}
				</div>
				<div className="px-4 py-4 sm:px-5">
					{/* Confirm */}
					{state === "confirm" && tool && (
						<div className="space-y-4">
							<BodyText className="text-muted">
								{t(translation.InstallToolModal.WillRun, { name: tool.displayName })}
							</BodyText>

							<CommandPreview command={tool.installCommand} />
							{tool.installNote && <SmallText>{tool.installNote}</SmallText>}
						</div>
					)}
					{state === "installing" && (
						<ActionStatus
							title={t(translation.InstallToolModal.Installing, { name: tool?.displayName })}
							description={t(translation.InstallToolModal.InstallingDesc)}
						/>
					)}
					{state === "done" && (
						<ActionStatus
							success={success}
							output={output}
							title={
								success
									? t(translation.InstallToolModal.InstallSuccess, { name: tool?.displayName })
									: t(translation.InstallToolModal.InstallFailed)
							}
							description={!success && output ? t(translation.InstallToolModal.FailedDesc) : undefined}
						/>
					)}
				</div>
				{/* Footer */}
				<div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3 sm:px-5 empty:hidden">
					{state === "confirm" && (
						<>
							<LabelButton
								className={actionStyle}
								label={translation.GlobalTerm.Cancel}
								variant="default"
								onClick={onClose}
							/>
							<LabelButton
								className={actionStyle}
								label={translation.GlobalTerm.Install}
								variant="accent"
								onClick={handleInstall}
							/>
						</>
					)}

					{state === "done" && (
						<LabelButton
							className={actionStyle}
							label={translation.GlobalTerm.Done}
							variant="default"
							onClick={onClose}
						/>
					)}
				</div>
			</div>
		</BaseModal>
	);
}
