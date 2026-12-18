// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { createAppControl } from "@/features/agents/lib/app-control/controller";
import { appTools } from "@/features/agents/lib/swarm/app-tools";
import { answerApproval, pendingApprovals } from "@/features/agents/lib/swarm/swarm-approval";
import { reserveLeader, revokeLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

function setup() {
	const goTo = vi.fn();
	const selectProject = vi.fn(() => true);
	const control = createAppControl({
		root: () => document.body,
		goTo,
		selectProject,
		tasksLabel: () => "Tasks — Demo",
	});
	const panels = [{ runId: "worker", title: "Worker", projectPath: "/a b" }];
	const release = vi.fn();
	const host = {
		leader: reserveLeader("actions", "claude", true).bind("lead", "/a b"),
		appControl: () => control,
		projects: () => [{ projectName: "Demo", projectPath: "/a b" }],
		sessions: () => ({ list: () => panels }),
		release,
	} as unknown as SwarmHost;
	const call = (name: string, args = {}) => appTools.find((tool) => tool.name === name)!.run(args, host);
	return { call, goTo, selectProject, panels, release };
}

afterEach(() => {
	revokeLeader("lead");
	vi.useRealTimers();
	vi.unstubAllGlobals();
	document.body.innerHTML = "";
});

it("uses the validated Settings section", async () => {
	vi.useFakeTimers();
	const { call, goTo } = setup();
	await expect(call("app_open_settings", { tab: "unknown" })).rejects.toThrow();
	const result = call("app_open_settings", { tab: "Keyboard" });
	await vi.runAllTimersAsync();
	await result;
	expect(goTo.mock.calls).toEqual([["/settings?section=keyboard"]]);
});

it("selects the project and opens Tasks without toggling it closed", async () => {
	vi.useFakeTimers();
	const { call, goTo, selectProject } = setup();
	document.body.innerHTML =
		'<div data-tour="monitor-tools"><button aria-label="Tasks — Demo" aria-pressed="false"></button></div>';
	const button = document.querySelector("button")!;
	const click = vi.fn(() => button.setAttribute("aria-pressed", "true"));
	button.onclick = click;
	for (const project of ["Demo", "/a b"]) {
		const result = call("app_open_tasks", { project });
		await vi.runAllTimersAsync();
		await result;
	}
	expect(selectProject).toHaveBeenCalledWith("/a b");
	expect(goTo).toHaveBeenCalledWith("/agents?project=%2Fa%20b");
	expect(click).toHaveBeenCalledTimes(1);
});

it.each(["declined", "gone", "approved"] as const)("checks approval and session before closing (%s)", async (state) => {
	const { call, panels, release } = setup();
	const result = call("app_close_panel", { runId: "worker" });
	const [pending] = pendingApprovals();
	expect(pending.request.kind).toBe("app");
	expect(release).not.toHaveBeenCalled();
	if (state === "gone") panels.pop();
	answerApproval(pending.id, state === "declined" ? state : "approved");
	if (state === "approved") {
		await result;
		expect(release).toHaveBeenCalledWith("worker");
	} else {
		await expect(result).rejects.toThrow();
		expect(release).not.toHaveBeenCalled();
	}
});

it("requests full screen from approval and exits when active", async () => {
	const { call } = setup();
	const requestFullscreen = vi.fn();
	const exitFullscreen = vi.fn();
	const view = {
		fullscreenEnabled: true,
		fullscreenElement: false,
		documentElement: { requestFullscreen },
		exitFullscreen,
	};
	vi.stubGlobal("document", view);
	const result = call("app_toggle_fullscreen");
	expect(requestFullscreen).not.toHaveBeenCalled();
	answerApproval(pendingApprovals()[0].id, "approved");
	await result;
	expect(requestFullscreen).toHaveBeenCalledOnce();
	view.fullscreenElement = true;
	await call("app_toggle_fullscreen");
	expect(exitFullscreen).toHaveBeenCalledOnce();
});
