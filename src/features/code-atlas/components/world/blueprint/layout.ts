import type { Vec3 } from "../../../lib/atlas-layout";

const RADIUS = 12;

/** Where the items of a blueprint stand around its core: evenly on a ring, the first at the back. */
export function ringPositions(count: number): Vec3[] {
	return Array.from({ length: count }, (_, at) => {
		const angle = -Math.PI / 2 + (at * 2 * Math.PI) / Math.max(1, count);
		return [Math.cos(angle) * RADIUS * 1.15, 0, Math.sin(angle) * RADIUS];
	});
}
