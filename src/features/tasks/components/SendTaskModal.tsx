import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { Task } from "@/shared/lib/tasks/types";
import type { PtySession } from "@/shared/types/lazify";
import { CaptionText, SectionTitle, SmallText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";
import { Toast } from "@/shared/ui/toast/Toast";

import { useRunningAgents } from "../hooks/use-running-agents";
import { useStillOpen } from "../hooks/use-still-open";
import { handOverPrompt } from "../lib/hand-over-prompt";
import { useTaskLabels } from "./labels";

interface SendTaskModalProps {
	open: boolean;
	task: Task | null;
	/** Called once the prompt is on its way, so the caller can follow it. */
	onSent: (session: PtySession) => void;
	onClose: () => void;
}

/**
 * Hands a task to an agent.
 *
 * The prompt is built here from the stored task — same preset, same context as
 * anywhere else — and pasted into the chosen session. The exact text is kept in
 * the task's history, so what the agent was told is never a guess afterwards.
 */
export function SendTaskModal(props: Readonly<SendTaskModalProps>) {
	return (
		<BaseModal open={props.open} onClose={props.onClose}>
			{props.open && props.task ? <SendCard {...props} task={props.task} /> : null}
		</BaseModal>
	);
}

function SendCard({ task, onSent, onClose }: Readonly<SendTaskModalProps & { task: Task }>) {
	const { t } = useTranslation();
	const labels = useTaskLabels();
	const stillOpen = useStillOpen();
	const { agents, failed } = useRunningAgents(true);
	const [failure, setFailure] = useState<string | null>(null);
	const [busyId, setBusyId] = useState<string | null>(null);

	const send = async (session: PtySession) => {
		setBusyId(session.runId);

		setFailure(null);

		try {
			const built = await globalThis.lazify.buildTaskPrompt(task.id);
			if (!built) throw new Error(labels.taskGone);
			if (!built.prompt.trim()) throw new Error(labels.promptEmpty);

			const sent = await handOverPrompt({
				taskId: task.id,
				session,
				prompt: built.prompt.trim(),
				presetId: built.presetId,
				labels,
				stillWanted: stillOpen,
			});
			if (!sent) return;

			onSent(session);
			if (stillOpen()) onClose();
		} catch (reason) {
			setFailure(errorMessage(reason));
		} finally {
			setBusyId(null);
		}
	};

	return (
		<div
			className={clsx(
				"flex max-h-[80vh] w-[min(560px,92vw)] flex-col overflow-hidden",
				"rounded-xl border border-border bg-bg shadow-lg",
			)}
		>
			<header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
				<div className="min-w-0">
					<SectionTitle className="text-lg!">{t(translation.Tasks.SendPrompt)}</SectionTitle>
					<CaptionText tone="muted" title={task.name} className="mt-0.5 block truncate">
						{task.name}
					</CaptionText>
				</div>

				<IconButton
					icon="xmark"
					onClick={onClose}
					aria-label={t(translation.GlobalTerm.Close)}
					className="size-8 shrink-0 rounded-md! pointer-coarse:size-11"
				/>
			</header>

			<div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
				{agents?.map((session) => (
					<button
						key={session.runId}
						type="button"
						disabled={busyId !== null}
						onClick={() => void send(session)}
						className={clsx(
							"grid min-h-11 w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left",
							"hover:bg-text/4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
							busyId === session.runId ? "bg-accent/8" : "disabled:opacity-50",
						)}
					>
						<SmallText title={session.scriptName} className="truncate font-semibold text-text!">
							{session.scriptName}
						</SmallText>
						<CaptionText title={session.projectName} className="truncate">
							{session.projectName}
						</CaptionText>
						{busyId === session.runId ? (
							<CaptionText aria-hidden tone="accent">
								{t(translation.ApiStudio.Sending)}
							</CaptionText>
						) : null}
					</button>
				))}

				{!agents?.length ? (
					<div className="px-4 py-4">
						<CaptionText tone="muted">
							{failed
								? labels.agentsFailed
								: t(agents ? translation.PromptBuilder.NoAgentRunning : translation.GlobalTerm.Loading)}
						</CaptionText>
					</div>
				) : null}
			</div>

			{failure ? <Toast title={labels.sendFailed} message={failure} onClose={() => setFailure(null)} /> : null}
		</div>
	);
}
