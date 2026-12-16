import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

const DRAG_THRESHOLD_PX = 5;
const PANEL_SELECTOR = "[data-panel-run-id]";

/**
 * Drag-to-reorder for the monitor wall. Pointer events instead of HTML5
 * drag-and-drop: WebKit starts no drag from a draggable's button children,
 * leaves `relatedTarget` empty on `dragleave`, and renders the whole panel
 * (terminal canvas included) as the drag image.
 */
export function usePanelReorder(onReorder: (fromRunId: string, toRunId: string) => void) {
	const [draggingId, setDraggingId] = useState<string | null>(null);
	const [dropTargetId, setDropTargetId] = useState<string | null>(null);

	const onReorderRef = useRef(onReorder);
	onReorderRef.current = onReorder;

	const stopRef = useRef<(() => void) | null>(null);
	useEffect(() => () => stopRef.current?.(), []);

	const startDrag = useCallback((runId: string, down: ReactPointerEvent) => {
		if (down.button !== 0) return;

		const originX = down.clientX;
		const originY = down.clientY;
		let moved = false;
		let target: string | null = null;

		const move = (event: PointerEvent) => {
			if (event.buttons === 0) return stop();

			if (!moved) {
				if (Math.hypot(event.clientX - originX, event.clientY - originY) < DRAG_THRESHOLD_PX) return;

				moved = true;
				setDraggingId(runId);
				document.body.style.cursor = "grabbing";
			}

			const hovered = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(PANEL_SELECTOR)
				?.dataset.panelRunId;

			target = hovered && hovered !== runId ? hovered : null;
			setDropTargetId(target);
		};

		const stop = () => {
			globalThis.removeEventListener("pointermove", move);
			globalThis.removeEventListener("pointerup", drop);
			globalThis.removeEventListener("pointercancel", stop);
			globalThis.removeEventListener("keydown", cancelOnEscape);
			document.body.style.cursor = "";
			stopRef.current = null;
			setDraggingId(null);
			setDropTargetId(null);
		};

		const drop = () => {
			if (moved && target) onReorderRef.current(runId, target);
			if (moved) swallowNextClick();
			stop();
		};

		function cancelOnEscape(event: KeyboardEvent) {
			if (event.key === "Escape") stop();
		}

		stopRef.current?.();
		stopRef.current = stop;
		globalThis.addEventListener("pointermove", move);
		globalThis.addEventListener("pointerup", drop);
		globalThis.addEventListener("pointercancel", stop);
		globalThis.addEventListener("keydown", cancelOnEscape);
	}, []);

	return { draggingId, dropTargetId, startDrag };
}

/** The click that follows a drag's release must not press the button under it. */
function swallowNextClick() {
	const swallow = (event: Event) => event.stopPropagation();

	globalThis.addEventListener("click", swallow, { capture: true, once: true });
	setTimeout(() => globalThis.removeEventListener("click", swallow, { capture: true }), 0);
}
