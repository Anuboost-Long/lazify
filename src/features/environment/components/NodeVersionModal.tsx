import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { runAction } from "@/features/environment/actions";
import { environmentLabels } from "@/features/environment/labels";
import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { NvmNodeVersion } from "@/shared/types/lazify";
import { BodyText, CardTitle, SmallText, MonoText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { actionStyle } from "./action-style";
import { ActionStatus } from "./ToolDialogContent";

interface NodeVersionModalProps {
	open: boolean;
	onClose: () => void;
	onSelect?: (version: string) => void;
}

type ModalState = "loading" | "list-failed" | "nvm-missing" | "nvm-empty" | "ready" | "installing" | "install-done";

export function NodeVersionModal({ open, onClose, onSelect }: Readonly<NodeVersionModalProps>) {
	const { t, i18n } = useTranslation();
	const [state, setState] = useState<ModalState>("loading");
	const [versions, setVersions] = useState<NvmNodeVersion[]>([]);
	const [selected, setSelected] = useState<string | null>(null);
	const [installOutput, setInstallOutput] = useState("");
	const [installSuccess, setInstallSuccess] = useState(false);
	const [failure, setFailure] = useState("");
	const [applying, setApplying] = useState<"session" | "default" | null>(null);

	const latestLoad = useRef(0);

	const load = useCallback(async () => {
		const request = ++latestLoad.current;
		setFailure("");
		setState("loading");
		let result: Awaited<ReturnType<typeof globalThis.lazify.nvmListVersions>>;
		try {
			result = await globalThis.lazify.nvmListVersions();
		} catch (error) {
			if (request !== latestLoad.current) return;
			setFailure(errorMessage(error));
			setState("list-failed");
			return;
		}
		if (request !== latestLoad.current) return;
		if (!result.nvmAvailable) {
			setState("nvm-missing");
		} else if (result.versions.length === 0) {
			setState("nvm-empty");
		} else {
			setVersions(result.versions);
			const current = result.versions.find((v) => v.current);
			setSelected(current?.version ?? result.versions[0]?.version ?? null);
			setState("ready");
		}
	}, []);

	useEffect(() => {
		if (open) void load();
	}, [open, load]);

	const handleInstall = useCallback(async () => {
		latestLoad.current++;
		setState("installing");
		const result = await runAction(() => globalThis.lazify.installNvm());
		setInstallOutput(result.output);
		setInstallSuccess(result.success);
		setState("install-done");
	}, []);

	const apply = async (mode: "session" | "default") => {
		if (!selected) return;
		setApplying(mode);
		setFailure("");
		// The default only affects future shells. Also switch this session.
		const result = await runAction(async () => {
			if (mode === "default") {
				const saved = await globalThis.lazify.nvmSetDefault(selected);
				if (!saved.success) return saved;
			}
			return globalThis.lazify.nvmUse(selected);
		});
		setApplying(null);
		if (!result.success) {
			setFailure(result.output || environmentLabels(i18n.language).node);
			return;
		}
		onSelect?.(selected);
		onClose();
	};
	const busy = !!applying || state === "installing";
	return (
		<BaseModal
			overlayClassName="motion-reduce:[&_*]:transition-none! motion-reduce:[&_*]:animate-none!"
			open={open}
			cancellable={!busy}
			onClose={busy ? undefined : onClose}
		>
			<div className="w-120 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto wrap-anywhere rounded-xl border border-border bg-soft shadow-lg">
				<div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-5">
					<CardTitle as="h3">{t(translation.NodeVersionModal.Title)}</CardTitle>
					<IconButton
						icon="xmark"
						title={t(translation.GlobalTerm.Close)}
						className="size-9 shrink-0 rounded-md! pointer-coarse:size-11 focus-visible:outline-2 focus-visible:outline-accent"
						onClick={onClose}
						disabled={busy}
					/>
				</div>
				<div className="px-4 py-4 sm:px-5">
					{state === "loading" && <ActionStatus title={t(translation.NodeVersionModal.ScanningNvm)} />}
					{state === "list-failed" && (
						<div className="space-y-3">
							<ActionStatus success={false} title={environmentLabels(i18n.language).versions} output={failure} />
							<LabelButton
								className={actionStyle}
								label={translation.GlobalTerm.Retry}
								variant="default"
								onClick={load}
							/>
						</div>
					)}
					{state === "nvm-missing" && (
						<div className="space-y-3">
							<div>
								<BodyText className="font-medium">{t(translation.NodeVersionModal.NvmNotInstalled)}</BodyText>
								<SmallText className="mt-1">{t(translation.NodeVersionModal.NvmDesc)}</SmallText>
							</div>
							<LabelButton
								label={translation.NodeVersionModal.InstallNvm}
								variant="accent"
								className={actionStyle}
								onClick={handleInstall}
							/>
							<SmallText>{t(translation.NodeVersionModal.InstallNvmSubtitle)}</SmallText>
						</div>
					)}

					{/* nvm found but no versions listed */}
					{state === "nvm-empty" && (
						<div className="space-y-3">
							<div>
								<BodyText className="font-medium">{t(translation.NodeVersionModal.NoVersionsFound)}</BodyText>
								<SmallText className="mt-1">{t(translation.NodeVersionModal.NvmEmptyDesc)}</SmallText>
							</div>
							<LabelButton
								className={actionStyle}
								label={translation.GlobalTerm.Retry}
								variant="default"
								onClick={load}
							/>
						</div>
					)}

					{state === "installing" && (
						<ActionStatus
							title={t(translation.NodeVersionModal.InstallingNvm)}
							description={t(translation.NodeVersionModal.InstallingNvmDesc)}
						/>
					)}
					{state === "install-done" && (
						<div className="space-y-3">
							<ActionStatus
								success={installSuccess}
								output={installOutput}
								title={t(
									installSuccess ? translation.NodeVersionModal.NvmSuccess : translation.NodeVersionModal.NvmFailed,
								)}
								description={t(
									installSuccess
										? translation.NodeVersionModal.NvmSuccessDesc
										: translation.NodeVersionModal.NvmFailedDesc,
								)}
							/>
							{installSuccess && (
								<LabelButton
									className={actionStyle}
									label={translation.NodeVersionModal.RestartApp}
									onClick={() => globalThis.lazify.relaunchApp()}
								/>
							)}
						</div>
					)}

					{/* Version list */}
					{state === "ready" && (
						<div className="max-h-85 divide-y divide-border overflow-y-auto">
							{versions.map((ver) => (
								<button
									key={ver.version}
									type="button"
									aria-label={ver.version}
									aria-describedby={`node-${ver.version}-details`}
									aria-pressed={selected === ver.version}
									disabled={busy}
									onClick={() => setSelected(ver.version)}
									className="flex min-h-11 w-full min-w-0 items-center gap-3 px-2 py-2 text-left transition-colors hover:bg-text/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60"
								>
									<MonoText as="span" className="w-24 shrink-0 font-semibold tabular-nums text-text!">
										{ver.version}
									</MonoText>
									<span id={`node-${ver.version}-details`} className="flex min-w-0 flex-1 justify-between gap-3">
										<SmallText as="span" className="truncate">
											{ver.lts ? `LTS · ${ver.lts}` : null}
										</SmallText>
										{ver.current && <SmallText as="span">{t(translation.Extensions.Active)}</SmallText>}
									</span>
									<UiIcon
										name="check-circle"
										className={clsx("size-4 shrink-0 text-accent", selected !== ver.version && "invisible")}
									/>
								</button>
							))}
						</div>
					)}
				</div>

				{/* Footer */}
				{state === "ready" && (
					<div className="border-t border-border px-4 py-3 sm:px-5 empty:hidden">
						<div className="mb-3 flex items-center gap-2">
							<SmallText as="span" className="text-muted">
								{t(translation.GlobalTerm.Selected)}
							</SmallText>
							<MonoText as="span" className="font-semibold text-text!">
								{selected}
							</MonoText>
						</div>
						{failure && (
							<div role="alert" className="mb-3 whitespace-pre-wrap text-sm text-error">
								{failure}
							</div>
						)}
						<div className="flex flex-wrap justify-end gap-2">
							<LabelButton
								className={actionStyle}
								label={translation.GlobalTerm.Cancel}
								disabled={busy}
								onClick={onClose}
							/>
							{(["session", "default"] as const).map((mode) => (
								<LabelButton
									key={mode}
									className={actionStyle}
									label={
										applying === mode
											? translation.NodeVersionModal.Applying
											: mode === "session"
												? translation.NodeVersionModal.UseOnce
												: translation.NodeVersionModal.SetAsDefault
									}
									loading={applying === mode}
									disabled={!selected || busy}
									variant={mode === "session" ? "accent" : "default"}
									onClick={() => void apply(mode)}
								/>
							))}
						</div>
					</div>
				)}
			</div>
		</BaseModal>
	);
}
