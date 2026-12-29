import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { PtySession } from "@/shared/types/lazify";
import { BodyText, MonoText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { workspaceLabels } from "./labels";
import { PaneHeader } from "./PaneHeader";

const POLL_INTERVAL_MS = 3000;

interface SessionRowProps {
	session: PtySession;
	killing: boolean;
	onKill: () => void;
}

function SessionRow({ session, killing, onKill }: Readonly<SessionRowProps>) {
	const { t, i18n } = useTranslation();
	const labels = workspaceLabels(i18n.language);

	const startedLabel = new Date(session.startedAt).toLocaleTimeString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
	});

	return (
		<div
			className={clsx(
				"motion-safe:animate-fadeIn border-b border-border last:border-b-0 transition-opacity duration-200",
				killing && "opacity-50",
			)}
		>
			<div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 min-h-12 px-3 py-2.5 @lg:grid-cols-[minmax(0,1fr)_9rem_5rem_auto] @2xl:grid-cols-[minmax(0,1fr)_11rem_9rem_auto]">
				{/* Project / script */}
				<div className="min-w-0 flex-1">
					<div className="flex min-w-0 items-center gap-1.5">
						<MonoText as="span" title={session.projectName} className="truncate text-[13px] font-semibold text-text">
							{session.projectName}
						</MonoText>
						<span className="text-[12px] text-muted">/</span>
						<MonoText as="span" title={session.scriptName} className="truncate text-xs text-muted">
							{session.scriptName}
						</MonoText>
					</div>
					<MonoText title={session.projectPath} className="mt-1 truncate text-xs text-muted">
						{session.projectPath}
					</MonoText>
				</div>
				<div className="col-start-1 flex flex-wrap items-center gap-x-3 gap-y-1 @lg:col-auto @lg:flex-col @lg:items-start">
					{session.waiting ? (
						<span className="rounded-md px-1.5 py-0.5 text-xs font-medium bg-warning/10 text-warning">
							{labels.waiting}
						</span>
					) : (
						<span className="rounded-md px-1.5 py-0.5 text-xs font-medium bg-accent/10 text-accent">
							{t(translation.ScriptsPane.Running)}
						</span>
					)}
					<SmallText as="span" className="tabular-nums text-xs text-muted">
						PID {session.pid}
					</SmallText>
					<SmallText as="span" className="tabular-nums text-xs text-muted">
						{labels.started} {startedLabel}
					</SmallText>
				</div>

				{session.ports.length > 0 ? (
					<div className="col-start-1 flex flex-wrap gap-x-3 @lg:col-auto">
						{session.ports.map(({ port, command }) => (
							<span
								key={port}
								title={command}
								className="inline-flex items-center tabular-nums text-xs font-medium text-text"
							>
								:{port}
							</span>
						))}
					</div>
				) : (
					<SmallText as="span" className="col-start-1 text-xs text-muted @lg:col-auto">
						{t(translation.SessionsPane.NoPorts)}
					</SmallText>
				)}

				{/* Kill button */}
				<LabelButton
					className="col-start-2 row-start-1 @lg:col-auto @lg:row-auto"
					label={translation.SessionsPane.Kill}
					icon="stop-circle"
					variant="error"
					loading={killing}
					disabled={killing}
					onClick={onKill}
				/>
			</div>
		</div>
	);
}

export function SessionsPane() {
	const { t } = useTranslation();

	const [sessions, setSessions] = useState<PtySession[]>([]);
	// firstLoad: true until the very first response arrives — controls the spinner.
	// refreshing: true only during a manual refresh — controls the button and dims
	//             existing content without unmounting it (no layout shift).
	const [firstLoad, setFirstLoad] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [killing, setKilling] = useState<Set<string>>(new Set());
	const [killError, setKillError] = useState<string | null>(null);
	const lastRequestRef = useRef(0);
	/** Answers to requests up to this one are out of date. */
	const settledRequestRef = useRef(0);
	const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

	const load = useCallback(async () => {
		const request = ++lastRequestRef.current;
		try {
			const result = await globalThis.lazify.listSessions();
			if (request <= settledRequestRef.current) return;

			settledRequestRef.current = request;
			setSessions(result);
		} catch {
			// Non-critical — silently ignore
		}
	}, []);

	useEffect(() => {
		void load().finally(() => setFirstLoad(false));
		pollRef.current = setInterval(() => void load(), POLL_INTERVAL_MS);
		return () => {
			if (pollRef.current) clearInterval(pollRef.current);
		};
	}, [load]);

	const handleRefresh = async () => {
		setRefreshing(true);
		await load();
		setRefreshing(false);
	};

	const handleKill = async (runId: string) => {
		setKillError(null);
		setKilling((prev) => new Set(prev).add(runId));
		try {
			await globalThis.lazify.stopScript(runId);
			settledRequestRef.current = lastRequestRef.current;
			setSessions((prev) => prev.filter((s) => s.runId !== runId));
		} catch (error) {
			setKillError(errorMessage(error));
		} finally {
			setKilling((prev) => {
				const next = new Set(prev);
				next.delete(runId);
				return next;
			});
		}
	};

	const hasActiveSessions = sessions.length > 0;

	return (
		<section className="@container overflow-hidden rounded-xl border border-border bg-soft/50">
			{/* ── Header ── */}
			<PaneHeader icon="terminal" title={t(translation.SessionsPane.Title)}>
				<div className="flex flex-wrap items-center justify-end gap-2">
					{hasActiveSessions && (
						<SmallText as="span" className="inline-flex items-center gap-1.5 text-xs text-accent">
							{t(translation.SessionsPane.RunningCount, { count: sessions.length })}
						</SmallText>
					)}
					<LabelButton
						label={refreshing ? translation.GlobalTerm.Scanning : translation.GlobalTerm.Refresh}
						loading={refreshing}
						disabled={refreshing || firstLoad}
						onClick={() => void handleRefresh()}
					/>
				</div>
			</PaneHeader>

			<div>
				{killError && (
					<BodyText role="alert" className="wrap-anywhere px-3 py-3 text-sm text-error">
						{killError}
					</BodyText>
				)}

				{/* ── Spinner — only shown before the first response ever arrives ── */}
				{firstLoad && (
					<div className="flex items-center gap-2 px-3 py-3 text-sm text-muted">
						<UiIcon name="refresh-circle" className="h-4 w-4 motion-safe:animate-spin text-accent" />
						{t(translation.SessionsPane.Loading)}
					</div>
				)}

				{/* ── Content — mounted once and never unmounted during a refresh.
              Dims slightly while a refresh is in flight so the user knows
              an update is happening without any layout change. ── */}
				{!firstLoad && (
					<div className={clsx("transition-opacity duration-200", refreshing && "opacity-50")}>
						{!hasActiveSessions && (
							<div className="px-3 py-4">
								<BodyText className="text-sm font-medium">{t(translation.SessionsPane.EmptyTitle)}</BodyText>
								<SmallText className="mt-1 block text-xs text-muted">{t(translation.SessionsPane.EmptyDesc)}</SmallText>
							</div>
						)}

						{hasActiveSessions && (
							<div>
								{sessions.map((session) => (
									<SessionRow
										key={session.runId}
										session={session}
										killing={killing.has(session.runId)}
										onKill={() => void handleKill(session.runId)}
									/>
								))}
							</div>
						)}
					</div>
				)}
			</div>
		</section>
	);
}
