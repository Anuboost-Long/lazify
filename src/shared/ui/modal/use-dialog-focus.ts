import { useEffect, useRef, type RefObject } from "react";

const TABBABLE = 'a[href], button, input, select, textarea, iframe, [contenteditable="true"], [tabindex]';

function tabbable(dialog: HTMLElement) {
	return [...dialog.querySelectorAll<HTMLElement>(TABBABLE)].filter(
		(element) =>
			element.tabIndex >= 0 &&
			!element.matches(":disabled") &&
			!element.closest("[inert]") &&
			(element.checkVisibility?.() ?? true),
	);
}

/**
 * Moves focus into a dialog when it opens, keeps Tab inside it, and gives focus
 * back to what had it once the dialog is gone. `ready` is when its content is mounted.
 */
export function useDialogFocus(open: boolean, dialog: RefObject<HTMLElement | null>, ready = true) {
	const wasOpen = useRef(false);
	const opener = useRef<Element | null>(null);
	const lastInside = useRef<HTMLElement | null>(null);

	// Read while rendering: an autofocused field takes focus before any effect runs.
	if (open && !wasOpen.current) {
		opener.current = document.activeElement;
		lastInside.current = null;
	}
	wasOpen.current = open;

	useEffect(() => {
		const element = dialog.current;
		if (!open || !ready || !element) return;

		if (!element.contains(document.activeElement)) {
			(lastInside.current?.isConnected ? lastInside.current : element).focus({ preventScroll: true });
		}

		let leaving: ReturnType<typeof setTimeout> | undefined;

		function keepTabInside(event: KeyboardEvent) {
			if (event.key !== "Tab" || event.defaultPrevented || !element!.contains(event.target as Node)) return;

			const stops = tabbable(element!);
			const from = event.shiftKey ? stops[0] : stops.at(-1);
			const to = event.shiftKey ? stops.at(-1) : stops[0];

			if (document.activeElement === from || (event.shiftKey && document.activeElement === element)) {
				event.preventDefault();
				to?.focus();
				return;
			}

			// WebKit's Tab skips buttons unless keyboard navigation is on, so it can leave from the middle.
			clearTimeout(leaving);
			leaving = setTimeout(() => {
				if (!element!.contains(document.activeElement)) to?.focus();
			});
		}

		// On the window, after React's handlers, so a field that uses Tab itself has already said so.
		globalThis.addEventListener("keydown", keepTabInside);

		return () => {
			clearTimeout(leaving);
			globalThis.removeEventListener("keydown", keepTabInside);

			const active = document.activeElement;
			const inside = element.contains(active);
			if (inside) lastInside.current = active as HTMLElement;
			if (!inside && active !== document.body) return;
			if (opener.current instanceof HTMLElement && opener.current !== document.body) {
				opener.current.focus({ preventScroll: true });
			}
		};
	}, [open, ready, dialog]);
}
