import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

const STORAGE_KEY = "lazify.assistant-dock";
export const PILL_WIDTH = 40;
const PILL_HEIGHT = 40;
const MARGIN = 8;
const DRAG_THRESHOLD = 4;
const NUDGE = 16;

interface Position {
	x: number;
	y: number;
}

const TITLE_BAR_FALLBACK = 40;

const titleBarHeight = () =>
	Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--chain-title-bar-height")) ||
	TITLE_BAR_FALLBACK;

const clamp = ({ x, y }: Position): Position => {
	const top = titleBarHeight() + MARGIN;
	return {
		x: Math.min(Math.max(x, MARGIN), Math.max(MARGIN, globalThis.innerWidth - PILL_WIDTH - MARGIN)),
		y: Math.min(Math.max(y, top), Math.max(top, globalThis.innerHeight - PILL_HEIGHT - MARGIN)),
	};
};

function load(): Position {
	try {
		const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
		if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return clamp(saved);
	} catch {
		// fall through to the default corner
	}
	return clamp({ x: (globalThis.innerWidth - PILL_WIDTH) / 2, y: Infinity });
}

export function useDock() {
	const [position, setPosition] = useState(load);
	const [open, setOpen] = useState(false);
	const dragged = useRef(false);
	const drag = useRef<{ pointer: number; from: Position; startX: number; startY: number; moved: boolean } | null>(null);

	useEffect(() => {
		const refit = () => setPosition(clamp);
		globalThis.addEventListener("resize", refit);
		document.addEventListener("fullscreenchange", refit);
		return () => {
			globalThis.removeEventListener("resize", refit);
			document.removeEventListener("fullscreenchange", refit);
		};
	}, []);

	const save = (next: Position) => {
		setPosition(next);
		localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
	};

	const handleProps = {
		onPointerDown(event: PointerEvent<HTMLButtonElement>) {
			event.currentTarget.setPointerCapture?.(event.pointerId);
			dragged.current = false;
			drag.current = {
				pointer: event.pointerId,
				from: position,
				startX: event.clientX,
				startY: event.clientY,
				moved: false,
			};
		},
		onPointerMove(event: PointerEvent<HTMLButtonElement>) {
			const current = drag.current;
			if (current?.pointer !== event.pointerId) return;
			const dx = event.clientX - current.startX;
			const dy = event.clientY - current.startY;
			if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
			current.moved = true;
			dragged.current = true;
			setPosition(clamp({ x: current.from.x + dx, y: current.from.y + dy }));
		},
		onPointerUp(event: PointerEvent<HTMLButtonElement>) {
			const current = drag.current;
			if (current?.pointer !== event.pointerId) return;
			drag.current = null;
			if (current.moved) save(position);
		},
		onPointerCancel() {
			drag.current = null;
		},
		onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
			dragged.current = false;
			const step = {
				ArrowLeft: { x: -NUDGE, y: 0 },
				ArrowRight: { x: NUDGE, y: 0 },
				ArrowUp: { x: 0, y: -NUDGE },
				ArrowDown: { x: 0, y: NUDGE },
			}[event.key];
			if (!step) return;
			event.preventDefault();
			save(clamp({ x: position.x + step.x, y: position.y + step.y }));
		},
	};

	return { position, open, setOpen, handleProps, wasDragged: () => dragged.current };
}

export type Dock = ReturnType<typeof useDock>;
