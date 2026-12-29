import clsx from "clsx";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { NvmNodeVersion, NvmVersionList } from "@/shared/types/lazify";
import { BodyText, CardTitle, MonoText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { PaneHeader } from "./PaneHeader";

interface NodeVersionPaneProps {
	projectPath: string;
	pinnedVersion: string | null | undefined;
	onVersionChange: (version: string | null) => void;
}

export function NodeVersionPane({
	projectPath: _projectPath,
	pinnedVersion,
	onVersionChange,
}: Readonly<NodeVersionPaneProps>) {
	const { t } = useTranslation();

	const [versionList, setVersionList] = useState<NvmVersionList | null>(null);
	const [loading, setLoading] = useState(false);
	const [switching, setSwitching] = useState(false);
	const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

	const loadVersions = async () => {
		setLoading(true);
		try {
			const result = await globalThis.lazify.nvmListVersions();
			setVersionList(result);
		} catch (error) {
			setFeedback({ ok: false, message: errorMessage(error) });
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		void loadVersions();
	}, []);

	const handleSwitch = async (version: string) => {
		setSwitching(true);
		setFeedback(null);
		try {
			const result = await globalThis.lazify.nvmUse(version);
			if (result.success) {
				onVersionChange(version);
				setFeedback({ ok: true, message: t(translation.NodeVersionPane.SwitchSuccess, { version }) });
			} else {
				setFeedback({
					ok: false,
					message: result.output || t(translation.NodeVersionPane.SwitchError),
				});
			}
		} catch (err) {
			setFeedback({
				ok: false,
				message: errorMessage(err, t(translation.NodeVersionPane.SwitchError)),
			});
		} finally {
			setSwitching(false);
		}
	};

	const handleClear = () => {
		onVersionChange(null);
		setFeedback(null);
	};

	const nvmAvailable = versionList?.nvmAvailable ?? false;
	const versions: NvmNodeVersion[] = versionList?.versions ?? [];

	return (
		<div className="m-2 overflow-hidden rounded-xl border border-border bg-soft/50">
			{/* ── Header ── */}
			<PaneHeader
				summary={
					<>
						{pinnedVersion && <UiIcon name="pin" className="size-4 shrink-0 text-accent" />}
						<div className="min-w-0">
							<SmallText className="font-semibold text-muted">{t(translation.NodeVersionPane.Pinned)}</SmallText>
							<MonoText
								as="span"
								title={pinnedVersion ?? t(translation.NodeVersionPane.NonePinned)}
								className={clsx(
									"mt-0.5 block truncate text-[13px] font-semibold",
									pinnedVersion ? "text-text" : "text-muted",
								)}
							>
								{pinnedVersion ?? t(translation.NodeVersionPane.NonePinned)}
							</MonoText>
						</div>
					</>
				}
			>
				{pinnedVersion && (
					<LabelButton
						label={translation.NodeVersionPane.Clear}
						icon="xmark"
						disabled={switching}
						onClick={handleClear}
						className="hover:border-error/30 hover:text-error"
					/>
				)}
				<LabelButton
					label={loading ? translation.GlobalTerm.Scanning : translation.GlobalTerm.Refresh}
					loading={loading}
					disabled={loading || switching}
					onClick={() => void loadVersions()}
				/>
			</PaneHeader>

			<div className="space-y-2 pt-2">
				{/* ── Feedback banner ── */}
				{feedback && (
					<div
						className={clsx(
							"border-l-2 px-3 py-2 text-sm",
							feedback.ok ? "border-success/25 bg-success/8 text-success" : "border-error/25 bg-error/8 text-error",
						)}
					>
						{feedback.message}
					</div>
				)}

				{/* ── nvm unavailable ── */}
				{!loading && versionList && !nvmAvailable && (
					<div className="px-3 py-3">
						<CardTitle className="text-sm">{t(translation.NodeVersionPane.NvmUnavailable)}</CardTitle>
						<BodyText tone="muted" className="mt-1 text-xs">
							{t(translation.NodeVersionPane.NvmUnavailableDesc)}
						</BodyText>
					</div>
				)}

				{/* ── Loading ── */}
				{loading && (
					<div className="flex items-center gap-2 px-3 py-3 text-sm text-muted">
						<UiIcon name="refresh-circle" className="h-4 w-4 motion-safe:animate-spin text-accent" />
						{t(translation.NodeVersionPane.Loading)}
					</div>
				)}

				{/* ── Version list ── */}
				{!loading && nvmAvailable && versions.length > 0 && (
					<div>
						<SmallText className="font-semibold mb-2 px-3 text-muted">
							{t(translation.NodeVersionPane.AvailableVersions)} · {versions.length}
						</SmallText>
						<div className="border-t border-border">
							{versions.map((v) => {
								const isPinned = pinnedVersion === v.version;
								return (
									<div
										key={v.version}
										className={clsx(
											"group relative overflow-hidden border-b border-border last:border-b-0 transition-colors",
											isPinned ? "bg-accent/5" : "hover:bg-text/3",
										)}
									>
										<div className="flex flex-wrap items-center gap-2 min-h-12 px-3 py-2.5">
											<div className="min-w-0 flex-[1_1_8rem]">
												<MonoText
													as="span"
													title={v.version}
													className="block truncate text-[13px] font-semibold leading-5 text-text"
												>
													{v.version}
												</MonoText>
												<div className="mt-0.5 flex flex-wrap items-center gap-1.5">
													{isPinned && (
														<span className="text-xs font-semibold text-accent">
															{t(translation.NodeVersionPane.Pinned)}
														</span>
													)}
													{v.current && (
														<SmallText
															as="span"
															className="rounded-md px-1.5 py-0.5 text-xs font-medium bg-accent/10 text-accent"
														>
															{t(translation.NodeVersionPane.Current)}
														</SmallText>
													)}
													{v.lts && (
														<SmallText as="span" className="text-xs font-bold text-muted">
															{t(translation.NodeVersionPane.Lts)} · {v.lts}
														</SmallText>
													)}
												</div>
											</div>

											<LabelButton
												label={isPinned ? translation.NodeVersionPane.Switch : translation.NodeVersionPane.PinAndSwitch}
												variant="accent"
												loading={switching}
												disabled={switching || isPinned}
												onClick={() => void handleSwitch(v.version)}
												className={isPinned ? "cursor-default opacity-60" : ""}
											/>
										</div>
									</div>
								);
							})}
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
