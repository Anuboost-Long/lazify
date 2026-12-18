import { useEffect, useLayoutEffect, useRef, useState } from "react";

type Point = Readonly<{ x: number; y: number }>;

const PULSE_MS = 600;
const REST_INSET = 40;
const CURSOR_SIZE = 20;
const TAKEOVER_EVENTS = ["pointerdown", "wheel", "keydown", "touchstart"] as const;

export function useAgentCursor(target: Element | null, onTakeover: () => void, resting: boolean) {
	const [point, setPoint] = useState<Point | null>(null);
	const [pulseId, setPulseId] = useState(0);
	const [pulsing, setPulsing] = useState(false);
	const takeover = useRef(onTakeover);

	useEffect(() => {
		takeover.current = onTakeover;
	}, [onTakeover]);

	useLayoutEffect(() => {
		if (!target) return;
		const place = () => {
			if (!target.isConnected) return;
			const { left, top, width, height } = target.getBoundingClientRect();
			setPoint({ x: left + width / 2, y: top + height / 2 });
		};
		place();
		globalThis.addEventListener("resize", place);
		globalThis.addEventListener("scroll", place, true);
		return () => {
			globalThis.removeEventListener("resize", place);
			globalThis.removeEventListener("scroll", place, true);
		};
	}, [target]);

	useLayoutEffect(() => {
		if (target || !resting) return;
		const rest = () =>
			setPoint((last) => {
				const { innerWidth, innerHeight } = globalThis;
				if (!last) return { x: innerWidth - REST_INSET, y: innerHeight - REST_INSET };
				const x = Math.max(0, Math.min(last.x, innerWidth - CURSOR_SIZE));
				const y = Math.max(0, Math.min(last.y, innerHeight - CURSOR_SIZE));
				return x === last.x && y === last.y ? last : { x, y };
			});
		rest();
		globalThis.addEventListener("resize", rest);
		return () => globalThis.removeEventListener("resize", rest);
	}, [target, resting]);

	useEffect(() => {
		if (!target) return;
		const pulse = () => setPulseId((id) => id + 1);
		target.addEventListener("click", pulse);
		return () => target.removeEventListener("click", pulse);
	}, [target]);

	useEffect(() => {
		if (!pulseId) return;
		setPulsing(true);
		const timer = setTimeout(() => setPulsing(false), PULSE_MS);
		return () => clearTimeout(timer);
	}, [pulseId]);

	useEffect(() => {
		if (!target) return;
		const handle = (event: Event) => {
			const isEscape = event.type === "keydown" && (event as KeyboardEvent).key === "Escape";
			if (isEscape || event.isTrusted) takeover.current();
		};
		for (const type of TAKEOVER_EVENTS) globalThis.addEventListener(type, handle, true);
		return () => {
			for (const type of TAKEOVER_EVENTS) globalThis.removeEventListener(type, handle, true);
		};
	}, [target]);

	return { point, pulsing: pulsing && target !== null, pulseId };
}
