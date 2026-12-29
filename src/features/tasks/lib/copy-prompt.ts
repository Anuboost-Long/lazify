import { reportFailure } from "@/shared/ui/toast/failure-toast";

import type { TaskLabels } from "../components/labels";

/** False when the clipboard refused, which the user has then been told. */
export async function copyPrompt(prompt: string, labels: TaskLabels): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(prompt);
		return true;
	} catch {
		reportFailure(labels.copyFailed, labels.copyFailedHint);
		return false;
	}
}
