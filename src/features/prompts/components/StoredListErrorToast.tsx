import { Toast } from "@/shared/ui/toast/Toast";

import type { StoredListError } from "../hooks/use-stored-list";
import { usePromptLabels } from "./labels";

interface StoredListErrorToastProps {
	error: StoredListError | null;
	onClose: () => void;
}

export function StoredListErrorToast({ error, onClose }: Readonly<StoredListErrorToastProps>) {
	const labels = usePromptLabels();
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
