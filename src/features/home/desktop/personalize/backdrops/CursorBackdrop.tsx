import { useEffect, useRef, useState, type RefObject } from "react";

interface CursorBackdropProps {
	surface: RefObject<HTMLElement | null>;
	still: boolean;
}

export function CursorBackdrop({ surface, still }: Readonly<CursorBackdropProps>) {
	const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
	const frame = useRef<number | null>(null);

	useEffect(() => {
		const element = surface.current;
		if (!element || still) return;

		const onMove = (event: PointerEvent) => {
			if (frame.current !== null) return;

			frame.current = requestAnimationFrame(() => {
				frame.current = null;

				const bounds = element.getBoundingClientRect();
				setPoint({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
			});
		};

		const cancelFrame = () => {
			if (frame.current !== null) cancelAnimationFrame(frame.current);
			frame.current = null;
		};

		const onLeave = () => {
			cancelFrame();
			setPoint(null);
		};

		element.addEventListener("pointermove", onMove);
		element.addEventListener("pointerleave", onLeave);

		return () => {
			element.removeEventListener("pointermove", onMove);
			element.removeEventListener("pointerleave", onLeave);
			cancelFrame();
		};
	}, [surface, still]);

	return (
		<div aria-hidden="true" className="absolute inset-0 overflow-hidden [container-type:size]">
			<div
				style={{
					background: `radial-gradient(circle,
						rgb(var(--lz-accent) / 18%) 0,
						rgb(var(--lz-accent) / 16%) 48px,
						rgb(var(--lz-accent) / 10%) 110px,
						rgb(var(--lz-accent) / 8%) 150px,
						rgb(var(--lz-accent) / 4.5%) 210px,
						rgb(var(--lz-accent) / 1%) 280px,
						rgb(var(--lz-accent) / 0%) 340px)`,
					transform: point
						? `translate3d(${point.x}px, ${point.y}px, 0) translate(-50%, -50%)`
						: "translate3d(50cqw, 50cqh, 0) translate(-50%, -50%)",
					opacity: still || point ? 1 : 0.35,
				}}
				className="absolute top-0 left-0 size-[720px] transition-opacity duration-500 will-change-transform"
			/>
		</div>
	);
}
