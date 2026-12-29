import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { PromptPreset } from "@/features/prompts/lib/types";
import { translation } from "@/i18n/translation";
import { errorMessage } from "@/platform/error-message";
import type { Task, TaskInput, TaskStatus } from "@/shared/lib/tasks/types";
import type { PtySession } from "@/shared/types/lazify";
import { CaptionText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";
import { SegmentedTabs, type SegmentedTab } from "@/shared/ui/SegmentedTabs";
import { Toast } from "@/shared/ui/toast/Toast";

import { PromptComposer, PromptPreviewPane, usePromptDraft } from "../../prompts";
import { useStillOpen } from "../hooks/use-still-open";
import { copyPrompt } from "../lib/copy-prompt";
import { handOverPrompt } from "../lib/hand-over-prompt";
import { keepEdits, type TaskFields } from "../lib/task-fields";
import { useTaskLabels } from "./labels";
import { SendToAgentPicker } from "./SendToAgentPicker";
import { TaskMetaFields } from "./TaskMetaFields";
import { TaskRunHistory } from "./TaskRunHistory";

const STATUS_TABS: SegmentedTab<TaskStatus>[] = [
	{ id: "todo", label: translation.Tasks.StatusTodo },
	{ id: "doing", label: translation.Tasks.StatusDoing },
	{ id: "done", label: translation.Tasks.StatusDone },
];

interface TaskDetailPaneProps {
	/** The task being worked on, or null while one is being written. */
	task: Task | null;
	projectPath: string;
	projectName: string;
	presets: PromptPreset[];
	/** Resolves to false when nothing was saved. */
	onSaveTask: (input: TaskInput) => void | Promise<boolean>;
	/** Closing a task out, from the place it is being read. */
	onSetStatus: (status: TaskStatus) => void;
	onDeleteTask: () => void;
	/** Takes the user to the agent the prompt was just handed to. */
	onSent: () => void;
}

/**
 * A task, and the prompt it becomes — whether it exists yet or not.
 *
 * The fields on the left are the task as a person reads it; the text on the
 * right is what an agent is given. Editing the prompt belongs to this run
 * alone — saving writes the fields back, never the generated text.
 *
 * Writing a new task uses this same pane, minus the parts a task has to exist
 * to have: where it has got to, what it has been handed to, and deleting it.
 * They appear the moment it is saved.
 */
function saveLabel(saved: boolean, hasTask: boolean): string {
	if (saved) return translation.GlobalTerm.Saved;
	if (hasTask) return translation.Tasks.SaveToTask;

	return translation.GlobalTerm.Save;
}

export function TaskDetailPane({
	task,
	projectPath,
	projectName,
	presets,
	onSaveTask,
	onSetStatus,
	onDeleteTask,
	onSent,
}: Readonly<TaskDetailPaneProps>) {
	const { t } = useTranslation();
	const labels = useTaskLabels();
	const stillOpen = useStillOpen();
	const { draft, patch, reset, prompt, built, contextUnread, isEdited, setEdited, regenerate, suggestedPresetId } =
		usePromptDraft(projectPath, projectName, presets);
	const [copied, setCopied] = useState(false);
	const [saved, setSaved] = useState(false);
	const [historyKey, setHistoryKey] = useState(0);
	const [saving, setSaving] = useState(false);
	const [sending, setSending] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const loaded = useRef<Task | null | undefined>(undefined);
	const firstSave = useRef<TaskInput | null>(null);
	const latestDraft = useRef(draft);

	useEffect(() => {
		latestDraft.current = draft;
	}, [draft]);

	// Loaded whole when the selection changes. A newer copy of the same task
	// fills in only what the user has not touched: the rest is theirs until they
	// save it back.
	useEffect(() => {
		const before = loaded.current;
		if (before === task) return;
		loaded.current = task;

		if (!task) {
			firstSave.current = null;
			reset();
			return;
		}

		const { taskName, ...rest } = latestDraft.current;
		const base: TaskFields | null = before?.id === task.id ? before : before ? null : firstSave.current;
		if (!base) reset();

		const { name, description, requirements, notes, presetId, priority, deadline } = base
			? keepEdits({ name: taskName, ...rest }, base, task)
			: task;
		patch({ taskName: name, description, requirements, notes, presetId, priority, deadline });
	}, [task, patch, reset]);

	const copy = async () => {
		if (!(await copyPrompt(prompt, labels))) return;
		setCopied(true);
		setTimeout(() => setCopied(false), 2000);
	};

	const save = async () => {
		if (saving) return;

		const input: TaskInput = {
			projectPath,
			name: draft.taskName.trim() || task?.name || "",
			description: draft.description,
			requirements: draft.requirements,
			notes: draft.notes,
			presetId: draft.presetId,
			priority: draft.priority,
			deadline: draft.deadline,
		};

		if (!task) firstSave.current = input;
		setSaving(true);

		try {
			if ((await onSaveTask(input)) === false) return;
			setSaved(true);
			setTimeout(() => setSaved(false), 2000);
		} finally {
			setSaving(false);
		}
	};

	const send = async (session: PtySession) => {
		if (!task || !prompt.trim() || sending) return;

		setSending(true);
		setFailure(null);

		try {
			const sent = await handOverPrompt({
				taskId: task.id,
				session,
				prompt: prompt.trim(),
				presetId: built?.presetId ?? null,
				labels,
				stillWanted: stillOpen,
			});
			if (!sent || !stillOpen()) return;

			setHistoryKey((current) => current + 1);
			onSent();
		} catch (reason) {
			setFailure(errorMessage(reason));
		} finally {
			setSending(false);
		}
	};

	const nameless = !draft.taskName.trim() && !task;

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<div className="flex items-center justify-between gap-3">
				<CaptionText tone="muted">{t(task ? translation.Tasks.PromptHint : translation.Tasks.AddTaskHint)}</CaptionText>

				<div className="flex shrink-0 items-center gap-2">
					{/* Where a task is set by hand, from the place it is being read.
              Whatever moves a task on its own, the person reading it always
              has the final say — and a say that takes one click. */}
					{task ? <SegmentedTabs tabs={STATUS_TABS} active={task.status} onSelect={onSetStatus} /> : null}

					{task ? (
						<IconButton
							icon="trash"
							onClick={onDeleteTask}
							aria-label={t(translation.Tasks.DeleteTask)}
							className="size-9 rounded-md! hover:text-error! pointer-coarse:size-11"
						/>
					) : null}

					{/* This pane stays open after saving, so the button says so itself —
              there is no modal closing to stand in for a confirmation. */}
					<LabelButton
						label={saveLabel(saved, Boolean(task))}
						variant="accent"
						onClick={() => void save()}
						disabled={nameless || saving}
						className="h-9! pointer-coarse:min-h-11"
					/>
				</div>
			</div>

			<div className="flex min-h-0 flex-1 gap-4">
				<div className="@container flex min-h-0 min-w-0 w-[42%] flex-col gap-3">
					<PromptComposer draft={draft} presets={presets} suggestedPresetId={suggestedPresetId} onPatch={patch} />

					<TaskMetaFields draft={draft} onPatch={patch} />
				</div>

				<div className="flex min-h-0 min-w-0 flex-1 flex-col">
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

			{/* A task that does not exist yet has been handed to nobody. */}
			{task ? (
				<div className="max-h-28 shrink-0 overflow-y-auto border-t border-border pt-2">
					<TaskRunHistory key={historyKey} taskId={task.id} />
				</div>
			) : null}

			<div className="flex shrink-0 items-center justify-end gap-2">
				<LabelButton
					label={copied ? translation.GlobalTerm.Done : translation.PromptBuilder.Copy}
					onClick={() => void copy()}
					disabled={!prompt.trim()}
					className="h-8! pointer-coarse:min-h-11"
				/>

				{/* Handing it over records the run against the task, so there has to be
            a task first. Saving is one click away and the picker comes back. */}
				{task ? (
					<SendToAgentPicker disabled={!prompt.trim() || sending} onSend={(session) => void send(session)} />
				) : null}
			</div>

			{failure ? <Toast title={labels.sendFailed} message={failure} onClose={() => setFailure(null)} /> : null}
		</div>
	);
}
