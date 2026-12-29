import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { TaskAgentRun } from "@/shared/lib/tasks/types";
import { CaptionText } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";

import { copyPrompt } from "../lib/copy-prompt";
import { useTaskLabels } from "./labels";

interface TaskRunHistoryProps {
	taskId: string;
}

function when(iso: string): string {
	const at = new Date(iso);
	if (Number.isNaN(at.getTime())) return iso;

	return `${at.toLocaleDateString()} ${at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

/** What this task has already been sent to an agent, and exactly how it read. */
export function TaskRunHistory({ taskId }: Readonly<TaskRunHistoryProps>) {
	const { t } = useTranslation();
	const labels = useTaskLabels();
	const [runs, setRuns] = useState<TaskAgentRun[] | null>(null);
	const [failed, setFailed] = useState(false);
	const [copiedId, setCopiedId] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		globalThis.lazify.listTaskRuns(taskId).then(
			(loaded) => {
				if (!cancelled) setRuns(loaded);
			},
			() => {
				if (!cancelled) setFailed(true);
			},
		);

		return () => {
			cancelled = true;
		};
	}, [taskId]);

	const copy = async (run: TaskAgentRun) => {
		if (!(await copyPrompt(run.generatedPrompt, labels))) return;
		setCopiedId(run.id);
		setTimeout(() => setCopiedId(null), 2000);
	};

	if (!runs?.length) {
		return (
			<CaptionText tone="muted" className="block">
				{failed ? labels.historyFailed : t(runs ? translation.Tasks.NoRuns : translation.GlobalTerm.Loading)}
			</CaptionText>
		);
	}

	return (
		<div className="divide-y divide-border">
			{runs.map((run) => (
				<div key={run.id} className="flex items-center gap-2">
					<CaptionText title={run.agentLabel} className="min-w-0 flex-1 truncate font-semibold">
						{run.agentLabel}
					</CaptionText>
					<CaptionText className="tabular-nums">{when(run.startedAt)}</CaptionText>
					<IconButton
						icon={copiedId === run.id ? "check-circle" : "code"}
						onClick={() => void copy(run)}
						aria-label={t(translation.Tasks.CopyRunPrompt)}
						className="size-8 rounded-md! pointer-coarse:size-11"
					/>
				</div>
			))}
		</div>
	);
}
