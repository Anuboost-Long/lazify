import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { environmentLabels } from "@/features/environment/labels";
import { groupListeners, groups, isLocal, parentFolder, type Listener } from "@/features/environment/lib/listeners";
import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import { CaptionText, CardTitle, MonoText, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";
import { ConfirmModal } from "@/shared/ui/modal/ConfirmModal";

import { actionStyle } from "./action-style";
import { portLabels } from "./ports/labels";

type ListeningProcess = Awaited<ReturnType<typeof globalThis.lazify.listListeningProcesses>>[number];

/** Whether a fresh list still shows the process the user agreed to stop, holding no port they weren't told about. */
function isStillSame(asked: Listener, rows: ListeningProcess[]) {
	const now = rows.filter((row) => row.pid === asked.pid);
	return (
		now.length > 0 &&
		now.every((row) => !row.isProtected && row.commandLine === asked.commandLine && asked.ports.includes(row.port))
	);
}

export function PortReaperSection({ onAskToStop }: Readonly<{ onAskToStop?: () => void }>) {
	const { t, i18n } = useTranslation();
	const labels = environmentLabels(i18n.language);
	const [listError, setListError] = useState<string | null>(null);
	const [processes, setProcesses] = useState<ListeningProcess[] | null>(null);
	const [loading, setLoading] = useState(false);
	const [pending, setPending] = useState<Listener | null>(null);
	const [killing, setKilling] = useState(false);
	const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(null);
	const copy = portLabels(i18n.language);

	const refresh = useCallback(async () => {
		setLoading(true);
		try {
			setProcesses(await globalThis.lazify.listListeningProcesses());
			setListError(null);
		} catch (error) {
			setListError(errorMessage(error));
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	const confirmKill = async () => {
		if (!pending || pending.isProtected || killing || loading || listError !== null) return;
		setKilling(true);
		try {
			if (isStillSame(pending, await globalThis.lazify.listListeningProcesses())) {
				const result = await globalThis.lazify.killListeningProcess(pending.pid);
				setFeedback({ tone: result.success ? "success" : "error", message: result.message });
			} else {
				setFeedback({ tone: "error", message: labels.changed });
			}
		} catch (error) {
			setFeedback({ tone: "error", message: [labels.kill, errorMessage(error)].join(" ") });
		}
		await refresh();
		setKilling(false);
		setPending(null);
	};

	const grouped = groupListeners(processes ?? []);
	const count = new Set(grouped.projects.map((row) => row.folder || row.pid)).size;

	return (
		<section className="@container flex min-w-0 flex-col gap-3">
			<div className="flex items-start gap-4">
				<div className="min-w-0 flex-1">
					<CardTitle as="h2">{copy.title}</CardTitle>
					<SmallText className="mt-1 max-w-[80ch] leading-5">{copy.about}</SmallText>
				</div>

				<LabelButton
					label={translation.GlobalTerm.Refresh}
					loading={loading}
					disabled={killing || !!pending}
					icon="refresh-circle"
					className={actionStyle}
					onClick={refresh}
				/>
			</div>

			{listError === null && processes?.length ? (
				<SmallText className="font-medium text-text!">{copy.summary(count)}</SmallText>
			) : null}

			{feedback ? (
				<div
					role="status"
					className={clsx(
						"flex items-center wrap-anywhere gap-2 rounded-xl border px-3 py-2",
						feedback.tone === "success" ? "border-accent/30 bg-accent/6" : "border-error/30 bg-error/6",
					)}
				>
					<SmallText className={feedback.tone === "success" ? "text-accent!" : "text-error!"}>
						{feedback.message}
					</SmallText>
					<IconButton
						className="ml-auto shrink-0 pointer-coarse:size-11"
						icon="xmark"
						title={t(translation.GlobalTerm.Dismiss)}
						onClick={() => setFeedback(null)}
					/>
				</div>
			) : null}

			{listError !== null && (
				<div role="alert" className="text-sm text-error wrap-anywhere">
					{labels.list} {listError}
				</div>
			)}
			{!processes?.length ? (
				listError !== null ? null : (
					<CaptionText tone="muted">
						{loading || processes === null ? t(translation.GlobalTerm.Scanning) : t(translation.PortReaper.Empty)}
					</CaptionText>
				)
			) : (
				groups.map((group) => {
					const rows = grouped[group];
					if (!rows.length) return null;
					const preview = [...new Set(rows.map((row) => row.name))].join(", ");
					return (
						<details
							key={group}
							open={group === "projects"}
							className="min-w-0 rounded-xl border border-border bg-soft/50 group/list"
						>
							<summary className="col-span-full flex items-center gap-2 pointer-coarse:min-h-11 cursor-pointer px-3 py-2 text-muted focus-visible:outline-2 focus-visible:outline-accent list-none [&::-webkit-details-marker]:hidden">
								<UiIcon
									name="arrow-right"
									className="size-4 shrink-0 self-center motion-safe:transition-transform group-open/list:rotate-90"
								/>
								<SmallText as="span" className="font-semibold text-text!">
									{copy[group]}
								</SmallText>
								<CaptionText as="span" className="tabular-nums">
									{rows.length}
								</CaptionText>
								<CaptionText as="span" tone="muted" title={preview} className="min-w-0 truncate group-open/list:hidden">
									{preview}
								</CaptionText>
							</summary>
							<div className="grid grid-cols-[minmax(0,1fr)_auto]">
								{rows.some((row) => row.isProtected) && (
									<CaptionText className="col-span-full border-t border-border block px-3 py-2" tone="muted">
										{copy.hint}
									</CaptionText>
								)}
								{rows.map((row) => (
									<div
										key={row.pid}
										className="col-span-full border-t border-border grid grid-cols-subgrid items-center has-[details[open]]:items-start gap-2 px-3 py-2"
									>
										<details className="group/row min-w-0 wrap-anywhere">
											<summary className="grid grid-cols-[auto_minmax(0,1fr)] @xl:grid-cols-[auto_minmax(0,1fr)_10rem] items-center gap-x-2 min-h-9 pointer-coarse:min-h-11 cursor-pointer py-0.5 text-muted focus-visible:outline-2 focus-visible:outline-accent list-none [&::-webkit-details-marker]:hidden">
												<UiIcon
													name="arrow-right"
													className="size-4 shrink-0 motion-safe:transition-transform group-open/row:rotate-90"
												/>
												<span className="text-xs">
													<SmallText as="span" className="font-semibold text-text!">
														{row.name}
													</SmallText>
													{row.agentFolder && (
														<CaptionText as="span" tone="muted" className="ml-2">
															{row.agentFolder}
														</CaptionText>
													)}
													{row.runtime && (
														<CaptionText as="span" className="ml-2">
															{row.runtime}
														</CaptionText>
													)}
													{group === "lazify" && !row.isProtected && (
														<CaptionText as="span" className="ml-2">
															{copy.another}
														</CaptionText>
													)}
													{row.isManaged && (
														<CaptionText as="span" className="ml-2">
															{t(translation.PortReaper.BadgeManaged)}
														</CaptionText>
													)}
													{group === "projects" && row.folder && (
														<CaptionText as="span" tone="muted" className="mt-0.5 block">
															{parentFolder(row.folder)}
														</CaptionText>
													)}
												</span>
												<span className="col-start-2 @xl:col-start-3 @xl:justify-end flex flex-wrap items-baseline gap-x-3">
													{group !== "projects" && <CaptionText as="span">{copy.port}</CaptionText>}
													{row.ports.map((port) => (
														<MonoText key={port} as="span" className="font-semibold tabular-nums text-accent!">
															{group === "projects" ? `localhost:${port}` : port}
														</MonoText>
													))}
												</span>
											</summary>
											<dl className="grid grid-cols-1 gap-x-4 @xl:grid-cols-[8rem_minmax(0,1fr)] @xl:gap-y-1.5 py-2 pl-6">
												{row.folder && (
													<>
														<CaptionText as="dt">{copy.folder}</CaptionText>
														<MonoText as="dd" className="mb-2 @xl:mb-0 text-text!">
															{row.folder}
														</MonoText>
													</>
												)}
												<CaptionText as="dt">{copy.reach}</CaptionText>
												<dd className="mb-2 @xl:mb-0">
													{row.sockets.map(({ address, port }) => (
														<SmallText key={address + ":" + port} className="text-text!">
															{address}:{port} · {isLocal(address) ? copy.local : copy.network}
														</SmallText>
													))}
												</dd>
												<CaptionText as="dt">{copy.command}</CaptionText>
												<MonoText as="dd" className="mb-2 @xl:mb-0 whitespace-pre-wrap text-text!">
													{row.commandLine || row.command}
												</MonoText>
												<CaptionText as="dt">{copy.pid}</CaptionText>
												<MonoText as="dd" className="text-text!">
													{row.pid}
												</MonoText>
											</dl>
										</details>
										{row.isProtected ? (
											<CaptionText className="py-2" tone="muted">
												{copy.locked}
											</CaptionText>
										) : (
											<LabelButton
												variant={group === "projects" ? "error" : "default"}
												className={actionStyle}
												label={copy.stop}
												accessibleName={[copy.stop, row.name, row.agentFolder].filter(Boolean).join(" ")}
												disabled={listError !== null || loading || killing}
												onClick={() => {
													onAskToStop?.();
													setPending(row);
												}}
											/>
										)}
									</div>
								))}
							</div>
						</details>
					);
				})
			)}

			<ConfirmModal
				open={pending !== null}
				title={t(translation.PortReaper.ConfirmTitle)}
				description={t(
					pending?.isManaged ? translation.PortReaper.ConfirmManagedDesc : translation.PortReaper.ConfirmDesc,
					{ port: pending?.ports.join(", ") ?? "", command: pending?.name ?? "" },
				)}
				confirmLabel={killing ? t(translation.GlobalTerm.Loading) : t(translation.PortReaper.Kill)}
				destructive
				onConfirm={() => void confirmKill()}
				onCancel={() => {
					if (!killing) setPending(null);
				}}
			/>
		</section>
	);
}
