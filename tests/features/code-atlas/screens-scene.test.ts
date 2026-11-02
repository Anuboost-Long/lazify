import { describe, expect, it } from "vitest";

import { createLensModel, type ScreenGroup } from "@/features/code-atlas/lib/lens-model";
import { groupKeyOf, MAX_PADS, screenNeighbours, screensStage } from "@/features/code-atlas/lib/screens-scene";

import { graphOf } from "./lens-fixture";

const model = createLensModel(graphOf());
const groups = model.screens(null);

describe("screens board stages", () => {
	it("starts on the route groups, the biggest first", () => {
		const stage = screensStage(groups, null, null);
		expect(stage.stage).toBe("groups");
		expect(stage.items.map((item) => item.kind)).toEqual(["group", "group"]);
		expect(stage.items.map((item) => item.title)).toEqual(["/", "/orders"]);
		expect(stage.page).toMatchObject({ index: 0, count: 1, from: 1, to: 2, total: 2 });
	});

	it("opens one group onto its screens, with the call count of each", () => {
		const stage = screensStage(groups, groups[0].key, null);
		expect(stage).toMatchObject({ stage: "screens", page: { count: 1 } });
		expect(stage.items[0]).toMatchObject({ kind: "screen", title: "/", calls: 2 });
	});

	it("shows a picked screen with the calls it reaches, each carrying its source", () => {
		const foundation = model.foundation("screen:project:admin:/");
		const stage = screensStage(groups, null, foundation);
		expect(stage.stage).toBe("reach");
		expect(stage.items).toHaveLength(foundation?.calls.length ?? -1);
		for (const item of stage.items) {
			expect(item).toMatchObject({ kind: "call" });
			if (item.kind === "call") expect(item.at.path).toMatch(/\.tsx?$/);
		}
	});

	it("pages through what doesn't fit instead of dropping it", () => {
		const crowded: ScreenGroup = {
			key: "many",
			segment: "/many",
			project: null,
			screens: Array.from({ length: MAX_PADS + 4 }, (_, at) => ({
				id: `screen:${at}`,
				name: `/many/${at}`,
				at: { path: "a.tsx", line: 1 },
				confidence: "verified",
				calls: at,
			})),
		};
		const first = screensStage([crowded], "many", null);
		expect(first.items).toHaveLength(MAX_PADS);
		expect(first.page).toMatchObject({ index: 0, count: 2, from: 1, to: MAX_PADS, total: MAX_PADS + 4 });
		expect(first.items[0]).toMatchObject({ title: `/many/${MAX_PADS + 3}` });
		const second = screensStage([crowded], "many", null, 1);
		expect(second.items).toHaveLength(4);
		expect(second.page).toMatchObject({ index: 1, from: MAX_PADS + 1, to: MAX_PADS + 4 });
		expect(screensStage([crowded], "many", null, 9).page.index).toBe(1);
		expect(screensStage([crowded], "many", null, -3).page.index).toBe(0);
	});

	it("steps from one screen to the next in its group, wrapping at the ends", () => {
		const group: ScreenGroup = {
			key: "g",
			segment: "/g",
			project: null,
			screens: ["a", "b", "c"].map((id, at) => ({
				id,
				name: `/g/${id}`,
				at: { path: "a.tsx", line: 1 },
				confidence: "verified",
				calls: at,
			})),
		};
		expect(screenNeighbours([group], "c")).toEqual({ position: 1, total: 3, prev: "a", next: "b" });
		expect(screenNeighbours([group], "a")).toEqual({ position: 3, total: 3, prev: "b", next: "c" });
		expect(screenNeighbours([groups[1]], groups[1].screens[0].id)).toBeNull();
	});

	it("finds the group a screen belongs to, so Back returns there", () => {
		expect(groupKeyOf(groups, "screen:project:admin:/orders/[id]")).toBe(groups[1].key);
		expect(groupKeyOf(groups, "nope")).toBeNull();
	});
});
