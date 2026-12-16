import { useLayoutEffect, useRef, useState, type DependencyList } from "react";

export function useModalHeight(open: boolean, dependencies: DependencyList) {
	const headerRef = useRef<HTMLElement | null>(null);
	const bodyRef = useRef<HTMLDivElement | null>(null);
	const [height, setHeight] = useState<number | null>(null);

	useLayoutEffect(() => {
		if (!open) {
			setHeight(null);
			return;
		}

		const measure = () => {
			const headerHeight = headerRef.current?.offsetHeight ?? 0;
			const body = bodyRef.current;
			const contentHeight = body?.firstElementChild?.scrollHeight ?? body?.scrollHeight ?? 0;
			const bodyStyles = body ? getComputedStyle(body) : null;
			const bodyPadding = bodyStyles
				? Number.parseFloat(bodyStyles.paddingTop) + Number.parseFloat(bodyStyles.paddingBottom)
				: 0;
			const bodyHeight = contentHeight + bodyPadding;
			const maxHeight = Math.min(704, globalThis.innerHeight * 0.88);

			setHeight(Math.min(maxHeight, headerHeight + bodyHeight));
		};

		const frame = requestAnimationFrame(measure);
		const observer = new ResizeObserver(measure);

		if (headerRef.current) observer.observe(headerRef.current);
		if (bodyRef.current) observer.observe(bodyRef.current);

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [open, ...dependencies]);

	return { bodyRef, headerRef, height };
}
