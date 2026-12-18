import { afterEach, describe, expect, it } from "vitest";

import { launchExtrasFor, setLaunchExtras } from "@/shared/lib/agents/launch-extras";

afterEach(() => {
	setLaunchExtras("a", null);
	setLaunchExtras("b", null);
});

describe("launch extras", () => {
	it("is empty until a feature registers", () => {
		expect(launchExtrasFor("claude")).toEqual({ args: [], env: {} });
	});

	it("joins every feature's extras for the agent being started, and drops them when removed", () => {
		setLaunchExtras("a", (agent) => (agent === "claude" ? { args: ["--x"], env: { A: "1" } } : null));
		setLaunchExtras("b", () => ({ args: ["--y"], env: { B: "2" } }));
		expect(launchExtrasFor("claude")).toEqual({ args: ["--x", "--y"], env: { A: "1", B: "2" } });
		expect(launchExtrasFor("codex")).toEqual({ args: ["--y"], env: { B: "2" } });
		setLaunchExtras("b", null);
		expect(launchExtrasFor("claude")).toEqual({ args: ["--x"], env: { A: "1" } });
	});
});
