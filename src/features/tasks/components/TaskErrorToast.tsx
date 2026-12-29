import type { StoredListError } from "@/features/prompts/hooks/use-stored-list";
import { Toast } from "@/shared/ui/toast/Toast";

import { useTaskLabels } from "./labels";

interface TaskErrorToastProps {
	error: StoredListError | null;
	onClose: () => void;
}

export function TaskErrorToast({ error, onClose }: Readonly<TaskErrorToastProps>) {
	const labels = useTaskLabels();
	if (!error) return null;

	return (
		<Toast
			key={`${error.during}-${error.message}`}
			title={error.during === "read" ? labels.readFailed : labels.changeFailed}
			message={error.message}
			onClose={onClose}
		/>
	);
}
