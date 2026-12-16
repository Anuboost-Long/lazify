import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type PointerEvent as ReactPointerEvent,
	type RefObject,
} from "react";

import type { MonitorPanelDimensions } from "./use-monitor-panels";

export const MIN_WIDTH_PX = 280;
const MIN_HEIGHT_PX = 180;

interface ResizeState {
	runId: string;
	dimensions: MonitorPanelDimensions;
}

export function usePanelResize(
	onSetDimensions: (runId: string, dimensions: MonitorPanelDimensions) => void,
	canvasRef?: RefObject<HTMLElement | null>,
) {
	const [resizing, setResizing] = useState<ResizeState | null>(null);
	const onSetDimensionsRef = useRef(onSetDimensions);
	onSetDimensionsRef.current = onSetDimensions;

	const stopRef = useRef<(() => void) | null>(null);
	useEffect(() => () => stopRef.current?.(), []);

	const startResize = useCallback(
		(runId: string, down: ReactPointerEvent) => {
			if (down.button !== 0) return;

			down.preventDefault();
			down.stopPropagation();

			const panel = (down.currentTarget as HTMLElement).closest<HTMLElement>("[data-panel-run-id]");
			if (!panel) return;

			const bounds = panel.getBoundingClientRect();
			const canvasBounds = canvasRef?.current?.getBoundingClientRect();
			const maxWidth = canvasBounds ? Math.max(MIN_WIDTH_PX, Math.floor(canvasBounds.right - bounds.left)) : Infinity;

			let dimensions = { width: Math.round(bounds.width), height: Math.round(bounds.height) };
			let moved = false;

			const move = (event: PointerEvent) => {
				const next = {
					width: Math.min(maxWidth, Math.max(MIN_WIDTH_PX, Math.round(bounds.width + event.clientX - down.clientX))),
					// The wall scrolls vertically. Its last row can grow past the current canvas.
					height: Math.max(MIN_HEIGHT_PX, Math.round(bounds.height + event.clientY - down.clientY)),
				};

				if (next.width === dimensions.width && next.height === dimensions.height) return;

				moved = true;
				dimensions = next;
				setResizing({ runId, dimensions });
			};

			const stop = () => {
				globalThis.removeEventListener("pointermove", move);
				globalThis.removeEventListener("pointerup", commit);
				globalThis.removeEventListener("pointercancel", stop);
				globalThis.removeEventListener("keydown", cancelOnEscape);
				document.body.style.cursor = "";
				stopRef.current = null;
				setResizing(null);
			};

			const commit = () => {
				if (moved) onSetDimensionsRef.current(runId, dimensions);
				if (moved) swallowNextClick();
				stop();
			};

			function cancelOnEscape(event: KeyboardEvent) {
				if (event.key === "Escape") stop();
			}

			stopRef.current?.();
			stopRef.current = stop;
			document.body.style.cursor = "nwse-resize";
			globalThis.addEventListener("pointermove", move);
			globalThis.addEventListener("pointerup", commit);
			globalThis.addEventListener("pointercancel", stop);
			globalThis.addEventListener("keydown", cancelOnEscape);
		},
		[canvasRef],
	);

	return { resizing, startResize };
}

function swallowNextClick() {
	const swallow = (event: Event) => event.stopPropagation();

	globalThis.addEventListener("click", swallow, { capture: true, once: true });
	setTimeout(() => globalThis.removeEventListener("click", swallow, { capture: true }), 0);
}
