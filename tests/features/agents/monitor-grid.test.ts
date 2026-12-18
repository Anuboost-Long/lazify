import { expect, it } from "vitest";

import { monitorGrid } from "@/features/agents/hooks/monitor-grid";

const a = { runId: "a", size: "default" } as const;
const b = { runId: "b", size: "default" } as const;
const tall = { runId: "t", size: "tall" } as const;

it("fills a fresh three-session wall without a manual resize", () => {
	const grid = monitorGrid(1200, "auto", [a, b, { ...a, runId: "c" }]);
	expect(grid.placements[0].gridRow).toBe("1 / span 2");
	expect(grid.placements[2]).toEqual({ gridColumn: "2 / span 1", gridRow: "2 / span 1" });
});

it("packs two short panels beside a tall one even after reorder", () => {
	expect(monitorGrid(1200, "auto", [tall, a, b]).placements).toEqual([
		{ gridColumn: "1 / span 1", gridRow: "1 / span 2" },
		{ gridColumn: "2 / span 1", gridRow: "1 / span 1" },
		{ gridColumn: "2 / span 1", gridRow: "2 / span 1" },
	]);
	for (const panels of [
		[a, tall, b],
		[a, b, tall],
	]) {
		const grid = monitorGrid(1200, 2, panels);
		expect(grid.placements[panels.indexOf(tall)]).toEqual({ gridColumn: "2 / span 1", gridRow: "1 / span 2" });
		expect(grid.placements[panels.indexOf(b)]).toEqual({ gridColumn: "1 / span 1", gridRow: "2 / span 1" });
	}
});

it("snaps a drag into two rows and retains the same tracks on release", () => {
	const dimensions = { width: 400, height: 720 };
	const live = monitorGrid(1200, 2, [a, b, { ...a, runId: "c" }], { runId: "a", dimensions });
	expect(live.placements[0].gridRow).toBe("1 / span 2");
	expect(live.style.gridTemplateColumns).toBe("400px 784px");
	expect(live.style.gridTemplateRows).toBe("352px 352px");
	expect(monitorGrid(1200, 2, [{ ...a, dimensions }, b, { ...a, runId: "c" }])).toEqual(live);
});

it("allocates the remaining pixels to either neighbour and collapses narrow walls", () => {
	const fixed = { ...a, dimensions: { width: 400, height: 352 } };
	expect(monitorGrid(1200, 2, [b, fixed]).style.gridTemplateColumns).toBe("784px 400px");
	expect(monitorGrid(696, 2, [fixed, b]).style.gridTemplateColumns).toBe("400px 280px");
	expect(monitorGrid(575, 2, [fixed, b]).columns).toBe(1);
});

it("fills the second column when a third panel opens after resizing the first", () => {
	const fixed = { ...a, dimensions: { width: 400, height: 320 } };
	const grid = monitorGrid(1200, "auto", [fixed, b, { ...a, runId: "c" }]);
	expect(grid.style.gridTemplateColumns).toBe("400px 784px");
	expect(grid.placements[1]).toEqual({ gridColumn: "2 / span 1", gridRow: "1 / span 2" });
	expect(grid.placements[2]).toEqual({ gridColumn: "1 / span 1", gridRow: "2 / span 1" });
});
