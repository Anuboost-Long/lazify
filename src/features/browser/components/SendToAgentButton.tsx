import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { PtySession } from "@/shared/types/lazify";
import { CaptionText, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { Tooltip } from "@/shared/ui/Tooltip";

import { useToolbarPanel } from "../hooks/use-toolbar-panel";

/**
 * Hands the page you are looking at to an agent that is already running.
 *
 * The reason the browser lives in this app rather than in a second window: the
 * docs page and the thing reading it are one keystroke apart. The URL is typed
 * into the agent's prompt but deliberately not submitted — same convention as
 * the file picker, since the user usually has a sentence to write around it.
 */

interface SendToAgentButtonProps {
	/** False while the browser is off-screen. */
	surfaceVisible: boolean;
	/** Address of the page in the active tab, or empty on the start page. */
	url: string;
	title: string;
}

export function SendToAgentButton({ surfaceVisible, url, title }: Readonly<SendToAgentButtonProps>) {
	const { t } = useTranslation();
	const { open, setOpen, rootRef, panelRef } = useToolbarPanel(surfaceVisible);
	const [agents, setAgents] = useState<PtySession[]>([]);
	const [listError, setListError] = useState<string | null>(null);
	const [sentTo, setSentTo] = useState<string | null>(null);
	const sentTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	useEffect(() => {
		if (!open) return;

		let isCurrent = true;
		setListError(null);
		globalThis.lazify
			.listSessions()
			.then((sessions) => {
				// Only agents can be typed at; a dev server would just get gibberish.
				if (isCurrent) setAgents(sessions.filter((session) => session.isAgent));
			})
			.catch((reason: unknown) => {
				if (!isCurrent) return;
				setAgents([]);
				setListError(errorMessage(reason));
			});

		return () => {
			isCurrent = false;
		};
	}, [open]);

	useEffect(() => () => clearTimeout(sentTimer.current), []);

	const send = (session: PtySession) => {
		// Trailing space, no newline: the agent sees the address as part of whatever
		// the user is still typing, rather than as a submitted message on its own.
		globalThis.lazify.ptyWrite(session.runId, `${url} `);
		setSentTo(session.runId);
		setOpen(false);
		clearTimeout(sentTimer.current);
		sentTimer.current = setTimeout(() => setSentTo(null), 2000);
	};

	const disabled = !url;

	return (
		<div ref={rootRef} className="relative shrink-0">
			<Tooltip content={t(translation.Browser.SendToAgent)} side="bottom">
				<button
					type="button"
					disabled={disabled}
					onClick={() => setOpen((current) => !current)}
					aria-label={t(translation.Browser.SendToAgent)}
					aria-expanded={open}
					className={clsx(
						"flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
						disabled ? "cursor-not-allowed text-muted opacity-40" : "text-text hover:bg-text/6",
						open && "bg-text/8",
						sentTo && "text-accent",
					)}
				>
					<UiIcon name={sentTo ? "check-circle" : "chat-question"} className="h-3.5 w-3.5" />
				</button>
			</Tooltip>

			{open ? (
				<div
					ref={panelRef}
					className={clsx(
						"absolute right-0 top-9 z-30 w-72 max-h-[65vh] overflow-y-auto rounded-xl",
						"border border-border bg-bg shadow-panel",
					)}
				>
					<div className="border-b border-border px-4 py-2.5">
						<SmallText className="text-text!">{t(translation.Browser.SendToAgent)}</SmallText>
						<CaptionText tone="muted" title={title || url} className="mt-0.5 block truncate">
							{title || url}
						</CaptionText>
					</div>

					{listError ? (
						<CaptionText tone="error" role="alert" className="block break-words px-4 py-3">
							{listError}
						</CaptionText>
					) : agents.length === 0 ? (
						<CaptionText tone="muted" className="block px-4 py-3">
							{t(translation.Browser.NoAgentsRunning)}
						</CaptionText>
					) : (
						<div className="max-h-64 overflow-y-auto py-1">
							{agents.map((session) => (
								<button
									key={session.runId}
									type="button"
									onClick={() => send(session)}
									className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left hover:bg-text/6"
								>
									<div className="min-w-0 flex-1">
										<SmallText title={session.scriptName} className="text-text! block truncate font-medium">
											{session.scriptName}
										</SmallText>
										<CaptionText tone="muted" title={session.projectName} className="block truncate">
											{session.projectName}
										</CaptionText>
									</div>
									{session.waiting ? (
										<span
											aria-hidden
											className="h-1.5 w-1.5 shrink-0 motion-safe:animate-pulse rounded-full bg-accent"
										/>
									) : null}
								</button>
							))}
						</div>
					)}

					<div className="border-t border-border bg-soft px-4 py-2">
						<CaptionText tone="muted" className="block leading-relaxed">
							{t(translation.Browser.SendToAgentHint)}
						</CaptionText>
					</div>
				</div>
			) : null}
		</div>
	);
}
