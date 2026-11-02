import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Vector3 } from "three";

import type { Vec3 } from "../../lib/atlas-layout";

export interface LabelAnchor {
	id: string;
	position: Vec3;
	/** Labels with a priority hide when they'd overlap a higher one; those without are always shown. */
	priority?: number;
}

/**
 * Keeps the world's labels on their buildings. The labels themselves are plain
 * DOM in the page's own React tree; this only moves them, once per rendered frame.
 */
export function LabelProjector({
	anchors,
	elements,
}: Readonly<{ anchors: LabelAnchor[]; elements: Map<string, HTMLElement> }>) {
	const point = useMemo(() => new Vector3(), []);
	const invalidate = useThree((state) => state.invalidate);

	useEffect(() => invalidate(), [anchors, invalidate]);

	useFrame(({ camera, size }) => {
		const placed: { x: number; y: number; width: number; height: number }[] = [];
		const ranked = anchors.some((anchor) => anchor.priority !== undefined)
			? [...anchors].sort((a, b) => (b.priority ?? Infinity) - (a.priority ?? Infinity))
			: anchors;
		for (const anchor of ranked) {
			const element = elements.get(anchor.id);
			if (!element) continue;
			point.set(...anchor.position).project(camera);
			const x = (point.x * 0.5 + 0.5) * size.width;
			const y = (-point.y * 0.5 + 0.5) * size.height;
			const offscreen = point.z > 1 || Math.abs(point.x) > 1.1 || Math.abs(point.y) > 1.1;
			element.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
			const box = { x, y, width: element.offsetWidth, height: element.offsetHeight };
			const covered =
				anchor.priority !== undefined &&
				placed.some(
					(other) =>
						Math.abs(other.x - box.x) < (other.width + box.width) / 2 &&
						Math.abs(other.y - box.y) < (other.height + box.height) / 2,
				);
			element.style.visibility = offscreen || covered ? "hidden" : "visible";
			if (!offscreen && !covered) placed.push(box);
		}
	});

	return null;
}

/** A ref callback that files an element under its label id until it unmounts. */
export function registerLabel(elements: Map<string, HTMLElement>, id: string) {
	return (element: HTMLElement | null) => {
		if (!element) return;
		elements.set(id, element);
		return () => {
			elements.delete(id);
		};
	};
}
