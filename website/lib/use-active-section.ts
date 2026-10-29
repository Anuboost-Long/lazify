"use client";

import { useEffect, useState } from "react";

/**
 * Tracks which of the given element ids is currently the one a reader is at,
 * for a scrollspy nav or a sticky visual that follows the text beside it.
 * `ids` must be a stable reference (declare it at module scope).
 */
export function useActiveSection(ids: readonly string[]): string {
	const [active, setActive] = useState(ids[0] ?? "");

	useEffect(() => {
		const elements = ids
			.map((id) => document.getElementById(id))
			.filter((el): el is HTMLElement => el !== null);
		if (elements.length === 0) return;

		const observer = new IntersectionObserver(
			(entries) => {
				const visible = entries.filter((entry) => entry.isIntersecting);
				if (visible.length === 0) return;
				const topMost = visible.reduce((a, b) => (a.boundingClientRect.top < b.boundingClientRect.top ? a : b));
				setActive(topMost.target.id);
			},
			{ rootMargin: "-20% 0px -65% 0px", threshold: 0 },
		);

		elements.forEach((el) => observer.observe(el));
		return () => observer.disconnect();
	}, [ids]);

	return active;
}
