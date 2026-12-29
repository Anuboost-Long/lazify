import clsx from "clsx";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useTaskLabels } from "@/features/tasks/components/labels";
import { copyPrompt } from "@/features/tasks/lib/copy-prompt";
import { translation } from "@/i18n/translation";
import type { Task } from "@/shared/lib/tasks/types";
import { pasteIntoTerminal } from "@/shared/lib/terminal-paste";
import { CaptionText, SectionTitle } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";

import { usePromptDraft } from "../hooks/use-prompt-draft";
import { usePromptPresets } from "../hooks/use-prompt-presets";
import { PromptComposer } from "./PromptComposer";
import { PromptPreviewPane } from "./PromptPreviewPane";

interface PromptBuilderCardProps {
	projectPath: string;
	projectName: string;
	/** The agent the prompt would go to, or null when none is running. */
	activeRunId: string | null;
	activeAgentLabel: string;
	/** Opened from a task: its fields fill the composer and runs are kept. */
	task?: Task | null;
	onClose: () => void;
}

/**
 * Writes the task on the left, reads the prompt on the right.
 *
 * The generated text never leaves this machine to be made: it is assembled from
 * the preset, the project's context and what was typed, so the same task always
 * produces the same instructions.
 */
export function PromptBuilderCard({
	projectPath,
	projectName,
	activeRunId,
	activeAgentLabel,
	task = null,
	onClose,
}: Readonly<PromptBuilderCardProps>) {
	const { t } = useTranslation();
	const { presets } = usePromptPresets();
	const { draft, patch, reset, prompt, built, contextUnread, isEdited, setEdited, regenerate, suggestedPresetId } =
		usePromptDraft(projectPath, projectName, presets);
	const [copied, setCopied] = useState(false);

	// Filled once, on mount: what the user types afterwards is theirs, not the
	// task's, until they save it back.
	useEffect(() => {
		if (!task) {
			reset();
			return;
		}

		patch({
			taskName: task.name,
			description: task.description,
			requirements: task.requirements,
			notes: task.notes,
			presetId: task.presetId,
			priority: task.priority,
			deadline: task.deadline,
		});
	}, [task, patch, reset]);

	const taskLabels = useTaskLabels();
	const copy = async () => {
		if (!(await copyPrompt(prompt, taskLabels))) return;
		setCopied(true);
		setTimeout(() => setCopied(false), 2000);
	};

	// Pasted rather than typed: a prompt is many lines, and a terminal submits on
	// every newline it is sent.
	const sendToAgent = () => {
		if (!activeRunId || !prompt.trim()) return;

		pasteIntoTerminal(activeRunId, prompt.trim());

		// Kept as sent, so the task's history shows the instructions that were
		// actually given rather than what the fields would build today.
		if (task) {
			void globalThis.lazify.recordTaskRun({
				taskId: task.id,
				agentRunId: activeRunId,
				agentLabel: activeAgentLabel,
				presetId: built?.presetId ?? null,
				generatedPrompt: prompt.trim(),
			});
		}

		onClose();
	};

	return (
		<div
			className={clsx(
				"flex h-[min(760px,88vh)] w-[min(1100px,92vw)] flex-col overflow-hidden",
				"rounded-xl border border-border bg-bg shadow-lg",
			)}
		>
			<header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
				<SectionTitle>{t(translation.PromptBuilder.Title)}</SectionTitle>

				<IconButton
					icon="xmark"
					onClick={onClose}
					aria-label={t(translation.GlobalTerm.Close)}
					className="size-8 shrink-0 pointer-coarse:size-11"
				/>
			</header>

			<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 md:flex-row md:gap-5 md:px-5 md:py-4">
				<div className="flex min-h-80 md:min-h-0 md:w-[42%] flex-col">
					<PromptComposer draft={draft} presets={presets} suggestedPresetId={suggestedPresetId} onPatch={patch} />
				</div>

				<div className="flex min-h-80 min-w-0 flex-1 flex-col md:min-h-0">
					<PromptPreviewPane
						prompt={prompt}
						isEdited={isEdited}
						contextCount={built?.usedEntryIds.length ?? 0}
						contextUnread={contextUnread}
						onEdit={setEdited}
						onRegenerate={regenerate}
					/>
				</div>
			</div>

			<footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
				<CaptionText tone="muted">
					{activeRunId ? t(translation.PromptBuilder.SendHint) : t(translation.PromptBuilder.NoAgentRunning)}
				</CaptionText>

				<div className="ml-auto flex flex-wrap gap-2">
					<LabelButton
						className="pointer-coarse:min-h-11"
						label={copied ? translation.GlobalTerm.Done : translation.PromptBuilder.Copy}
						variant={activeRunId ? "default" : "accent"}
						onClick={() => void copy()}
						disabled={!prompt.trim()}
					/>
					<LabelButton
						className="pointer-coarse:min-h-11"
						label={translation.PromptBuilder.SendToAgent}
						variant={activeRunId ? "accent" : "default"}
						onClick={sendToAgent}
						disabled={!activeRunId || !prompt.trim()}
					/>
				</div>
			</footer>
		</div>
	);
}
