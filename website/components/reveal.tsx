"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";

interface RevealProps {
	children: React.ReactNode;
	className?: string;
	/** Stagger multiple reveals in the same section by a few hundred ms. */
	delay?: number;
}

/** Fades and lifts content in once it enters the viewport, reusing the page's load-in keyframe. */
export function Reveal({ children, className, delay = 0 }: Readonly<RevealProps>) {
	const ref = useRef<HTMLDivElement>(null);
	const [visible, setVisible] = useState(false);

	useEffect(() => {
		const node = ref.current;
		if (!node) return;

		const observer = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) {
					setVisible(true);
					observer.disconnect();
				}
			},
			{ threshold: 0.2 },
		);
		observer.observe(node);
		return () => observer.disconnect();
	}, []);

	return (
		<div
			ref={ref}
			style={{ transitionDelay: visible ? `${delay}ms` : "0ms" }}
			className={clsx("reveal-on-scroll", visible && "reveal-in", className)}
		>
			{children}
		</div>
	);
}
