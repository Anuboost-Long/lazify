import { useEffect, useRef, useState } from "react";

import { useCoverGuests } from "@/shared/ui/GuestView";
import { useEscapeLayer } from "@/shared/ui/modal/use-escape-layer";

/** A toolbar button's panel: open over the page until Escape, a click elsewhere, or the browser leaving the screen. */
export function useToolbarPanel(surfaceVisible: boolean) {
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement | null>(null);
	const panelRef = useRef<HTMLDivElement | null>(null);
	useCoverGuests(open, panelRef);
	useEscapeLayer(open, () => setOpen(false));

	useEffect(() => {
		if (!surfaceVisible) setOpen(false);
	}, [surfaceVisible]);

	useEffect(() => {
		if (!open) return;

		const onPointerDown = (event: MouseEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		};

		// A click in the page beside the panel never reaches this document, only takes its focus.
		const onBlur = () => setOpen(false);

		document.addEventListener("mousedown", onPointerDown);
		globalThis.addEventListener("blur", onBlur);
		return () => {
			document.removeEventListener("mousedown", onPointerDown);
			globalThis.removeEventListener("blur", onBlur);
		};
	}, [open]);

	return { open, setOpen, rootRef, panelRef };
}
