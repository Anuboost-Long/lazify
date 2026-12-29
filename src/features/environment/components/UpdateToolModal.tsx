import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { runAction } from "@/features/environment/actions";
import { translation } from "@/i18n/translation";
import type { DetectedTool, ToolUpdateInfo } from "@/shared/types/lazify";
import { CardTitle, SmallText, MonoText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { actionStyle } from "./action-style";
import { ActionStatus, CommandPreview } from "./ToolDialogContent";

interface UpdateToolModalProps {
	tool: DetectedTool | null;
	updateInfo: ToolUpdateInfo | null;
	open: boolean;
	onClose: () => void;
	onUpdated: (toolName: string) => void;
}

type UpdateState = "result" | "updating" | "done";

export function UpdateToolModal({ tool, updateInfo, open, onClose, onUpdated }: Readonly<UpdateToolModalProps>) {
	const { t } = useTranslation();
	const [state, setState] = useState<UpdateState>("result");
	const [output, setOutput] = useState("");
	const [success, setSuccess] = useState(false);

	useEffect(() => {
		if (open) {
			setState("result");
			setOutput("");
			setSuccess(false);
		}
	}, [open]);

	const handleUpdate = useCallback(async () => {
		if (!tool) return;
		setState("updating");
		const result = await runAction(() => globalThis.lazify.updateTool(tool.name));
		setOutput(result.output);
		setSuccess(result.success);
		setState("done");
		if (result.success) onUpdated(tool.name);
	}, [tool, onUpdated]);

	const norm = (v: string | null) => v?.replace(/^v/, "").trim() || null;
	const hasUpdate = updateInfo?.hasUpdate ?? false;
	const currentVersion = norm(tool?.version ?? null);

	return (
		<BaseModal
			overlayClassName="motion-reduce:[&_*]:transition-none! motion-reduce:[&_*]:animate-none!"
			open={open}
			onClose={state === "updating" ? undefined : onClose}
			cancellable={state !== "updating"}
		>
			<div className="w-120 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto wrap-anywhere rounded-xl border border-border bg-soft shadow-lg">
				<div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-5">
					<div className="min-w-0">
						{state === "result" && hasUpdate && <SmallText>{t(translation.UpdateToolModal.UpdateAvailable)}</SmallText>}
						<CardTitle as="h3" title={tool?.displayName} className="truncate">
							{tool?.displayName}
						</CardTitle>
					</div>
					{state !== "updating" && (
						<IconButton
							icon="xmark"
							title={t(translation.GlobalTerm.Close)}
							className="size-9 shrink-0 rounded-md! pointer-coarse:size-11 focus-visible:outline-2 focus-visible:outline-accent"
							onClick={onClose}
						/>
					)}
				</div>
				<div className="px-4 py-4 sm:px-5">
					{state === "result" && !hasUpdate && (
						<ActionStatus
							success
							title={t(translation.UpdateToolModal.AlreadyLatest)}
							description={currentVersion ?? undefined}
						/>
					)}
					{state === "result" && hasUpdate && tool && (
						<div className="space-y-4">
							<div className="grid grid-cols-2 gap-4">
								<div>
									<SmallText>{t(translation.UpdateToolModal.Installed)}</SmallText>
									<MonoText className="mt-1 text-text!">
										{currentVersion ?? t(translation.UpdateToolModal.Current)}
									</MonoText>
								</div>
								<div>
									<SmallText>{t(translation.UpdateToolModal.Latest)}</SmallText>
									<MonoText className="mt-1 font-semibold text-text!">
										{norm(updateInfo?.latestVersion ?? null) ?? "—"}
									</MonoText>
								</div>
							</div>
							<div>
								<SmallText className="mb-1">{t(translation.GlobalTerm.Command)}</SmallText>
								<CommandPreview command={tool.updateCommand} />
							</div>
						</div>
					)}
					{state === "updating" && (
						<ActionStatus
							title={t(translation.UpdateToolModal.Updating, { name: tool?.displayName })}
							description={t(translation.UpdateToolModal.UpdatingDesc)}
						/>
					)}
					{state === "done" && (
						<ActionStatus
							success={success}
							output={output}
							title={
								success
									? t(translation.UpdateToolModal.UpdateSuccess, { name: tool?.displayName })
									: t(translation.UpdateToolModal.UpdateFailed)
							}
							description={!success && output ? t(translation.UpdateToolModal.FailedDesc) : undefined}
						/>
					)}
				</div>
				{/* Footer */}
				<div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3 sm:px-5 empty:hidden">
					{state === "result" && hasUpdate && (
						<>
							<LabelButton
								className={actionStyle}
								label={translation.GlobalTerm.Cancel}
								variant="default"
								onClick={onClose}
							/>
							<LabelButton
								className={actionStyle}
								label={translation.GlobalTerm.Update}
								variant="accent"
								onClick={handleUpdate}
							/>
						</>
					)}

					{((state === "result" && !hasUpdate) || state === "done") && (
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
