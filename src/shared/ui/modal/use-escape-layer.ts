import { useEffect, useRef } from "react";

import { isComposing } from "@/shared/ui/form/composing";

type EscapeLayer = { current: (() => void) | undefined };

/** What is open over the page, the last one on top. Escape belongs to that one alone. */
const layers: EscapeLayer[] = [];

function onKeyDown(event: KeyboardEvent) {
	if (event.key !== "Escape" || event.defaultPrevented || isComposing(event)) return;
	layers.at(-1)?.current?.();
}

/** While `open`, sends Escape here. Without `onEscape` the key does nothing, and nothing beneath gets it either. */
export function useEscapeLayer(open: boolean, onEscape?: () => void) {
	const latest = useRef(onEscape);

	useEffect(() => {
		latest.current = onEscape;
	});

	useEffect(() => {
		if (!open) return;

		if (layers.push(latest) === 1) globalThis.addEventListener("keydown", onKeyDown);

		return () => {
			layers.splice(layers.indexOf(latest), 1);
			if (layers.length === 0) globalThis.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);
}
