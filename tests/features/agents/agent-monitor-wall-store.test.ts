// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";

import {
	loadWallLayout,
	nextWallOrder,
	pruneLayout,
	registerSession,
	saveWallLayout,
	type MonitorWallLayout,
} from "@/features/agents/hooks/monitor-session-registry";

function layout(overrides: Partial<MonitorWallLayout> = {}): MonitorWallLayout {
	return {
		refs: {},
		columns: "auto",
		activeRunId: null,
		monitorMode: true,
		workspaces: {},
		activeWorkspaceId: null,
		...overrides,
	};
}

describe("Live monitor wall layout", () => {
	beforeEach(() => {
		localStorage.clear();
	});

	it("starts empty, on auto, when nothing has been saved", () => {
		expect(loadWallLayout()).toEqual(layout());
	});

	it("round-trips each panel's size, its order, and the column choice", () => {
		saveWallLayout(
			layout({
				refs: {
					"run-1": { runId: "run-1", size: "large", order: 1 },
					"run-2": { runId: "run-2", size: "wide", order: 0 },
				},
				columns: 3,
				activeRunId: "run-2",
			}),
		);

		const loaded = loadWallLayout();

		expect(loaded.columns).toBe(3);
		expect(loaded.activeRunId).toBe("run-2");
		expect(loaded.refs["run-1"]).toEqual({ runId: "run-1", size: "large", order: 1 });
		expect(loaded.refs["run-2"].order).toBe(0);
	});

	it("round-trips a renamed panel's title", () => {
		saveWallLayout(
			layout({
				refs: {
					"run-1": { runId: "run-1", size: "wide", order: 0, title: "auth refactor" },
				},
			}),
		);

		expect(loadWallLayout().refs["run-1"].title).toBe("auth refactor");
	});

	it.each([undefined, false, true])("migrates legacy monitorMode %s while preserving panel metadata", (monitorMode) => {
		const panel = {
			runId: "old",
			order: 4,
			title: "Review",
			size: "wide" as const,
			dimensions: { width: 510, height: 360, updatedAt: 123 },
		};
		const saved = { refs: { old: panel }, columns: 2 as const, activeRunId: "old" };
		// JSON omits undefined, matching records written before the flag existed.
		localStorage.setItem("lazify-monitor-wall", JSON.stringify({ ...saved, monitorMode }));
		const migrated = loadWallLayout();
		expect(migrated).toEqual(layout(saved));
		expect(migrated.refs.old.workspaceId).toBeUndefined();
		const pruned = pruneLayout(migrated, new Set(["old"]));
		expect(pruned).toEqual(migrated);
		saveWallLayout(pruned);
		expect(loadWallLayout()).toEqual(migrated);
		expect(JSON.parse(localStorage.getItem("lazify-monitor-wall")!)).toEqual(migrated);
	});

	it("retains the selected workspace, its members, a solo and an idle workspace across save and reload", () => {
		const project = { projectName: "Demo", projectPath: "/demo", createdAt: "2026-01-01T00:00:00Z" };
		const workspaces = {
			alpha: { ...project, id: "alpha", name: "Alpha" },
			beta: { ...project, id: "beta", name: "Beta" },
		};
		const saved = layout({
			workspaces,
			activeWorkspaceId: "alpha",
			activeRunId: "worker",
			columns: 3,
			refs: {
				worker: { runId: "worker", workspaceId: "alpha", size: "large", order: 1, title: "Build" },
				solo: { runId: "solo", order: 0, size: "default" },
			},
		});
		localStorage.setItem("lazify-monitor-wall", JSON.stringify({ ...saved, monitorMode: false }));
		const migrated = loadWallLayout();
		expect(migrated).toEqual(saved);
		saveWallLayout(migrated);
		expect(loadWallLayout()).toEqual(saved);
		const pruned = pruneLayout(loadWallLayout(), new Set(["solo"]));
		expect(pruned).toEqual({ ...saved, activeRunId: null, refs: { solo: saved.refs.solo } });
		saveWallLayout(pruned);
		expect(loadWallLayout()).toEqual(pruned);
		expect(pruneLayout({ ...pruned, activeWorkspaceId: "removed" }, new Set(["solo"])).activeWorkspaceId).toBeNull();
	});

	it("keeps monitor mode through a prune", () => {
		const pruned = pruneLayout(
			layout({
				monitorMode: true,
				refs: { "run-dead": { runId: "run-dead", size: "wide", order: 0 } },
			}),
			new Set<string>(),
		);

		expect(pruned.monitorMode).toBe(true);
		expect(pruned.refs).toEqual({});
	});

	it("keeps a title through a prune", () => {
		const pruned = pruneLayout(
			layout({
				refs: {
					"run-1": { runId: "run-1", size: "default", order: 0, title: "flaky test hunt" },
					"run-dead": { runId: "run-dead", size: "wide", order: 1, title: "gone" },
				},
			}),
			new Set(["run-1"]),
		);

		expect(pruned.refs["run-1"].title).toBe("flaky test hunt");
		expect(pruned.refs["run-dead"]).toBeUndefined();
	});

	it("places a newly started session at the end, at the default size", () => {
		saveWallLayout(layout({ refs: { "run-1": { runId: "run-1", size: "large", order: 0 } } }));

		const order = nextWallOrder(loadWallLayout());
		const next = registerSession("run-2", order);

		expect(next.refs["run-2"]).toEqual({ runId: "run-2", size: "default", order: 1 });
		// Whoever started it, it is on the wall from here on.
		expect(loadWallLayout().refs["run-2"].order).toBe(1);
	});

	it("leaves an already-placed session where it is", () => {
		saveWallLayout(layout({ refs: { "run-1": { runId: "run-1", size: "wide", order: 4 } } }));

		expect(registerSession("run-1", nextWallOrder(loadWallLayout())).refs["run-1"]).toEqual({
			runId: "run-1",
			size: "wide",
			order: 4,
		});
	});

	it("keeps click order even when an earlier press resolves last", () => {
		saveWallLayout(layout({ refs: { "run-1": { runId: "run-1", size: "default", order: 0 } } }));

		// Two presses reserve their spot before either request settles.
		const firstPressOrder = nextWallOrder(loadWallLayout());
		const secondPressOrder = firstPressOrder + 1;

		// The second press's request resolves first, but it must not steal the
		// first press's slot.
		registerSession("run-3", secondPressOrder);
		registerSession("run-2", firstPressOrder);

		expect(loadWallLayout().refs["run-2"].order).toBe(1);
		expect(loadWallLayout().refs["run-3"].order).toBe(2);
	});

	it("prunes placements for runs that are no longer alive", () => {
		const pruned = pruneLayout(
			layout({
				refs: {
					"run-1": { runId: "run-1", size: "wide", order: 0 },
					"run-dead": { runId: "run-dead", size: "large", order: 1 },
				},
				activeRunId: "run-dead",
			}),
			new Set(["run-1"]),
		);

		expect(Object.keys(pruned.refs)).toEqual(["run-1"]);
		// The selection cannot point at a session that has gone.
		expect(pruned.activeRunId).toBeNull();
	});

	it("keeps the selection when its run is still alive", () => {
		const pruned = pruneLayout(
			layout({
				refs: { "run-1": { runId: "run-1", size: "default", order: 0 } },
				activeRunId: "run-1",
			}),
			new Set(["run-1"]),
		);

		expect(pruned.activeRunId).toBe("run-1");
	});

	it("falls back to empty rather than throwing on unreadable storage", () => {
		localStorage.setItem("lazify-monitor-wall", "{ not json");

		expect(loadWallLayout()).toEqual(layout());
	});
});
