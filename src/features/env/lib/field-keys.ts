import type { KeyboardEvent } from "react";

import { isComposing } from "@/shared/ui/form/composing";

/** Enter commits and Escape cancels this field alone, never a modal around it. */
export function fieldKeys(onCommit: () => void, onCancel: () => void) {
	return (event: KeyboardEvent) => {
		if (isComposing(event.nativeEvent) || (event.key !== "Enter" && event.key !== "Escape")) return;

		event.preventDefault();
		if (event.key === "Enter") onCommit();
		else onCancel();
	};
}
