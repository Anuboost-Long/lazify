import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { PtySession } from "@/shared/types/lazify";
import { CaptionText, SmallText } from "@/shared/typography";
import { useEscapeLayer } from "@/shared/ui/modal/use-escape-layer";

import { useRunningAgents } from "../hooks/use-running-agents";
import { useTaskLabels } from "./labels";

interface SendToAgentPickerProps {
	disabled: boolean;
	onSend: (session: PtySession) => void;
}

/**
 * Chooses which running agent the prompt goes to.
 *
 * The agents live on their own page, so the picker asks main which sessions are
 * running rather than assuming the one on screen.
 */
export function SendToAgentPicker({ disabled, onSend }: Readonly<SendToAgentPickerProps>) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const labels = useTaskLabels();
	const { agents, failed } = useRunningAgents(open);
	const rootRef = useRef<HTMLDivElement | null>(null);

	useEscapeLayer(open, () => setOpen(false));

	useEffect(() => {
		if (!open) return;

		const onPointerDown = (event: MouseEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		};

		document.addEventListener("mousedown", onPointerDown);
		return () => document.removeEventListener("mousedown", onPointerDown);
	}, [open]);

	return (
		<div ref={rootRef} className="relative">
			<button
				type="button"
				disabled={disabled}
				onClick={() => setOpen((current) => !current)}
				aria-expanded={open}
				className={clsx(
					"flex h-8 items-center rounded-md border border-accent/25 bg-accent/8 px-3 pointer-coarse:min-h-11",
					"text-xs font-semibold text-accent hover:bg-accent/15 focus-visible:outline-2 focus-visible:outline-accent",
					"disabled:cursor-not-allowed disabled:opacity-40",
				)}
			>
				{t(translation.PromptBuilder.SendToAgent)}
			</button>

			{open ? (
				<div
					className={clsx(
						"absolute bottom-full right-0 z-20 mb-2 max-h-[40vh] w-64 divide-y divide-border overflow-y-auto",
						"rounded-xl border border-border bg-bg shadow-lg",
					)}
				>
					{!agents?.length ? (
						<CaptionText tone="muted" className="block px-3 py-3">
							{failed
								? labels.agentsFailed
								: t(agents ? translation.PromptBuilder.NoAgentRunning : translation.GlobalTerm.Loading)}
						</CaptionText>
					) : (
						agents.map((session) => (
							<button
								key={session.runId}
								type="button"
								onClick={() => {
									onSend(session);
									setOpen(false);
								}}
								className="flex min-h-11 w-full items-center px-3 py-2 text-left hover:bg-text/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
							>
								<div className="min-w-0 flex-1">
									<SmallText title={session.scriptName} className="text-text! block truncate">
										{session.scriptName}
									</SmallText>
									<CaptionText tone="muted" title={session.projectName} className="block truncate">
										{session.projectName}
									</CaptionText>
								</div>
							</button>
						))
					)}
				</div>
			) : null}
		</div>
	);
}
