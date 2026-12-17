import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

const STORAGE_KEY = "lazify.assistant-dock";
export const OPEN_WIDTH = 320;
export const COLLAPSED_WIDTH = 200;
const HANDLE_HEIGHT = 48;
const MARGIN = 8;
const DRAG_THRESHOLD = 4;
const NUDGE = 16;

interface Position {
	x: number;
	y: number;
}

const clamp = ({ x, y }: Position, width = OPEN_WIDTH): Position => ({
	x: Math.min(Math.max(x, MARGIN), Math.max(MARGIN, globalThis.innerWidth - width - MARGIN)),
	y: Math.min(Math.max(y, MARGIN), Math.max(MARGIN, globalThis.innerHeight - HANDLE_HEIGHT - MARGIN)),
});

function load(): Position {
	try {
		const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
		if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return clamp(saved);
	} catch {
		// fall through to the default corner
	}
	return clamp({ x: Infinity, y: Infinity });
}

export function useDock() {
	const [position, setPosition] = useState(load);
	const [open, setOpen] = useState(true);
	const width = open ? OPEN_WIDTH : COLLAPSED_WIDTH;
	const drag = useRef<{ pointer: number; from: Position; startX: number; startY: number; moved: boolean } | null>(null);

	useEffect(() => {
		const refit = () => setPosition((current) => clamp(current, width));
		globalThis.addEventListener("resize", refit);
		return () => globalThis.removeEventListener("resize", refit);
	}, [width]);

	const save = (next: Position) => {
		setPosition(next);
		localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
	};

	const handleProps = {
		onPointerDown(event: PointerEvent<HTMLButtonElement>) {
			event.currentTarget.setPointerCapture?.(event.pointerId);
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
			setPosition(clamp({ x: current.from.x + dx, y: current.from.y + dy }, width));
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
			const step = {
				ArrowLeft: { x: -NUDGE, y: 0 },
				ArrowRight: { x: NUDGE, y: 0 },
				ArrowUp: { x: 0, y: -NUDGE },
				ArrowDown: { x: 0, y: NUDGE },
			}[event.key];
			if (!step) return;
			event.preventDefault();
			save(clamp({ x: position.x + step.x, y: position.y + step.y }, width));
		},
	};

	return { position, width, open, setOpen, handleProps };
}

export type Dock = ReturnType<typeof useDock>;
