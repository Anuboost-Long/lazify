import { describe, expect, it } from "vitest";

import { planTidyUp } from "@/features/agents/hooks/tidy-monitor-wall";
import type { MonitorPanel } from "@/features/agents/hooks/use-monitor-panels";
import type { ReadingShape } from "@/shared/terminal/terminal-pool";

function panel(runId: string, overrides: Partial<MonitorPanel> = {}): MonitorPanel {
	return {
		id: runId,
		runId,
		projectPath: `/work/${runId}`,
		projectName: runId,
		kind: "agent",
		sourceId: "dev",
		label: "dev",
		displayName: "dev",
		exited: false,
		size: "default",
		...overrides,
	};
}

const scores =
	(byRunId: Record<string, number> = {}) =>
	(runId: string) =>
		byRunId[runId] ?? 0;

const shapes =
	(byRunId: Record<string, Partial<ReadingShape>> = {}) =>
	(runId: string): ReadingShape => ({ wrapped: 0, structured: 0, ...byRunId[runId] });

const prose: Partial<ReadingShape> = { wrapped: 0.9 };
const table: Partial<ReadingShape> = { structured: 0.9 };
const both: Partial<ReadingShape> = { wrapped: 0.9, structured: 0.9 };

function plan(panels: MonitorPanel[], over: Partial<Parameters<typeof planTidyUp>[0]> = {}) {
	return planTidyUp({
		panels,
		waitingRunIds: [],
		overflowScreens: scores(),
		readingShape: shapes(),
		routineWork: scores(),
		columns: 3,
		...over,
	});
}

describe("Tidy up the live monitor wall", () => {
	it("puts whatever is waiting on the user first", () => {
		const order = plan([panel("agent-1"), panel("script-1", { kind: "script" })], {
			waitingRunIds: ["script-1"],
		}).order;

		expect(order).toEqual(["script-1", "agent-1"]);
	});

	it("sizes by how deep the output is, not how much of it there is", () => {
		const noisy = plan([panel("install")], { overflowScreens: scores({ install: 40 }) });
		const dense = plan([panel("diff")], { readingShape: shapes({ diff: table }) });

		expect(noisy.sizes["install"]).toBe("default");
		expect(dense.sizes["diff"]).toBe("wide");
	});

	it("gives prose height rather than width", () => {
		const sizes = plan([panel("agent-1"), panel("agent-2"), panel("agent-3")], {
			readingShape: shapes({ "agent-1": prose, "agent-2": prose }),
			columns: 2,
		}).sizes;

		expect(sizes).toEqual({ "agent-1": "tall", "agent-2": "tall", "agent-3": "default" });
	});

	it("keeps large to walls with a column to spare", () => {
		const panels = [panel("agent-1"), panel("agent-2"), panel("agent-3")];
		const onTwo = plan(panels, { readingShape: shapes({ "agent-1": both }), columns: 2 }).sizes;
		const onThree = plan(panels, { readingShape: shapes({ "agent-1": both }), columns: 3 }).sizes;

		expect(onTwo["agent-1"]).toBe("tall");
		expect(onThree["agent-1"]).toBe("large");
	});

	it("sinks an agent running errands below one doing real work", () => {
		const order = plan([panel("pushing"), panel("building")], {
			overflowScreens: scores({ pushing: 6 }),
			routineWork: scores({ pushing: 1 }),
		}).order;

		expect(order).toEqual(["building", "pushing"]);
	});

	it("fills the gap beside a tall panel instead of leaving a hole", () => {
		const sizes = plan([panel("agent-1"), panel("agent-2"), panel("agent-3")], {
			readingShape: shapes({ "agent-1": prose }),
			columns: 2,
		}).sizes;

		expect(sizes).toEqual({ "agent-1": "tall", "agent-2": "default", "agent-3": "default" });
	});

	it("keeps to one row when nothing is left to fill beside it", () => {
		const sizes = plan([panel("agent-1"), panel("agent-2")], {
			readingShape: shapes({ "agent-1": prose, "agent-2": prose }),
			columns: 2,
		}).sizes;

		expect(sizes).toEqual({ "agent-1": "default", "agent-2": "default" });
	});

	it("spans nothing at all in a single column", () => {
		const sizes = plan([panel("agent-1"), panel("agent-2")], {
			readingShape: shapes({ "agent-1": both, "agent-2": both }),
			columns: 1,
		}).sizes;

		expect(Object.values(sizes)).toEqual(["default", "default"]);
	});

	describe("while a swarm is running", () => {
		const lead = (runId = "lead") => panel(runId, { swarmRole: "leader" });
		const worker = (runId: string) => panel(runId, { swarmRole: "worker" });

		it("puts the lead first and gives it the most room", () => {
			const { order, sizes } = plan([worker("w1"), lead(), worker("w2"), worker("w3")], { columns: 3 });

			expect(order[0]).toBe("lead");
			expect(sizes).toEqual({ lead: "large", w1: "default", w2: "default", w3: "default" });
		});

		it("keeps the lead ahead of a worker that is waiting on the user", () => {
			const order = plan([worker("w1"), lead(), worker("w2")], { waitingRunIds: ["w1"], columns: 3 }).order;

			expect(order).toEqual(["lead", "w1", "w2"]);
		});

		it("never lets a worker be as big as the lead", () => {
			const { sizes } = plan([lead(), worker("w1"), worker("w2")], {
				readingShape: shapes({ w1: both, w2: table }),
				columns: 3,
			});

			expect(sizes["lead"]).toBe("large");
			expect(sizes["w1"]).toBe("tall");
			expect(sizes["w2"]).toBe("wide");
		});

		it("shrinks a worker that would otherwise match the lead's size", () => {
			const { sizes } = plan([lead(), worker("w1"), worker("w2")], {
				readingShape: shapes({ w1: prose }),
				columns: 2,
			});

			expect(sizes).toEqual({ lead: "tall", w1: "default", w2: "default" });
		});

		it("on two columns gives the lead the tall slot and keeps the workers small", () => {
			const { sizes } = plan([lead(), worker("w1"), worker("w2")], {
				readingShape: shapes({ w1: prose, w2: prose }),
				columns: 2,
			});

			expect(sizes).toEqual({ lead: "tall", w1: "default", w2: "default" });
		});

		it("gives a lone worker's lead the full row when a taller slot would leave holes", () => {
			const { sizes } = plan([lead(), worker("w1")], { columns: 3 });

			expect(sizes).toEqual({ lead: "wide", w1: "default" });
		});

		it("spans nothing in a single column", () => {
			const { sizes } = plan([lead(), worker("w1")], { columns: 1 });

			expect(Object.values(sizes)).toEqual(["default", "default"]);
		});

		it("leaves a lead with no live workers to the ordinary rules", () => {
			const order = plan([panel("agent-1"), lead()], { waitingRunIds: ["agent-1"] }).order;

			expect(order).toEqual(["agent-1", "lead"]);
		});

		it("does not favour a lead that has exited", () => {
			const { sizes } = plan([{ ...lead(), exited: true }, worker("w1")], { columns: 3 });

			expect(sizes["lead"]).toBe("default");
		});
	});
});
