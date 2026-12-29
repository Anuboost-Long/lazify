import { pasteIntoTerminal } from "@/shared/lib/terminal-paste";
import type { PtySession } from "@/shared/types/lazify";
import { reportFailure } from "@/shared/ui/toast/failure-toast";

import type { TaskLabels } from "../components/labels";

interface HandOver {
	taskId: string;
	session: PtySession;
	prompt: string;
	presetId: string | null;
	labels: TaskLabels;
	/** False once the user has closed what they were sending from. */
	stillWanted: () => boolean;
}

/**
 * Gives a prompt to a running agent and keeps it in the task's history.
 *
 * Rejects only while nothing has been sent. Once it has, a history that can't be
 * written is reported here instead, so nobody sends the same prompt twice.
 */
export async function handOverPrompt({ taskId, session, prompt, presetId, labels, stillWanted }: HandOver) {
	const running = await globalThis.lazify.listSessions();
	if (!stillWanted()) return false;
	if (!running.some(({ runId }) => runId === session.runId)) throw new Error(labels.agentEnded);

	// Pasted rather than typed: a prompt is many lines, and a terminal submits
	// on every newline it is sent. The paste waits for the terminal if the
	// agents page is not on screen yet.
	pasteIntoTerminal(session.runId, prompt);

	try {
		await globalThis.lazify.recordTaskRun({
			taskId,
			agentRunId: session.runId,
			agentLabel: session.scriptName,
			presetId,
			generatedPrompt: prompt,
		});
	} catch {
		reportFailure(labels.notKept, labels.notKeptHint);
	}

	return true;
}
