// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { loadWallLayout } from "@/features/agents/hooks/monitor-session-registry";
import { useMonitorPanels } from "@/features/agents/hooks/use-monitor-panels";

afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

it("tidies visible panels without stopping sessions, reordering or resizing hidden panels", async () => {
	const ids = ["a", "b", "c", "hidden"];
	const stopScript = vi.fn();
	vi.stubGlobal("lazify", {
		listSessions: async () =>
			ids.map((runId) => ({ runId, projectPath: "/app", projectName: "app", scriptName: "dev" })),
		listAgents: async () => [],
		onScriptStatus: () => () => {},
		onSessionKilled: () => () => {},
		stopScript,
	});
	const { result, unmount } = renderHook(() => useMonitorPanels());
	await waitFor(() => expect(result.current.panels).toHaveLength(4));
	const dimensions = { width: 420, height: 600 };
	act(() => ids.forEach((id) => result.current.setDimensions(id, dimensions)));
	act(() => result.current.tidyUp(["c"], 2, ids.slice(0, 3)));
	expect(result.current.panels.map((panel) => panel.runId)).toEqual(ids);
	const refs = loadWallLayout().refs;
	for (const id of ids.slice(0, 3)) {
		expect(refs[id]).toBeDefined();
		expect(refs[id].dimensions).toBeUndefined();
	}
	expect(refs.c.size).toBe("tall");
	expect([refs.a.size, refs.b.size]).toEqual(["default", "default"]);
	expect(refs.hidden.dimensions).toMatchObject(dimensions);
	expect(stopScript).not.toHaveBeenCalled();
	unmount();
});
