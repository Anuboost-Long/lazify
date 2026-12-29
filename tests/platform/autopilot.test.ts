import { beforeEach, describe, expect, it, vi } from "vitest";

const STORE = "/app/agent-autopilot.json";

let files: Record<string, string> = {};
let readFailure: unknown = null;

vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/app",
	readTextFile: async (path: string) => {
		if (readFailure) throw readFailure;
		return files[path] ?? null;
	},
	writeTextFile: async (path: string, text: string) => {
		await new Promise((resolve) => setTimeout(resolve, 0));
		files[path] = text;
	},
}));

const load = () => import("@/platform/autopilot");

beforeEach(() => {
	files = {};
	readFailure = null;
	vi.resetModules();
});

describe("autopilot settings", () => {
	it("keeps both projects excluded when they are switched off at the same time", async () => {
		const autopilot = await load();
		await autopilot.setAutopilot(true);

		await Promise.all([
			autopilot.setAutopilotProject("/work/one", false),
			autopilot.setAutopilotProject("/work/two", false),
		]);

		expect(autopilot.isAutopilotActive("/work/one")).toBe(false);
		expect(autopilot.isAutopilotActive("/work/two")).toBe(false);
		expect(JSON.parse(files[STORE]).excludedProjects).toEqual(["/work/one", "/work/two"]);
	});

	it("doesn't forget the excluded projects when the saved settings can't be read", async () => {
		const saved = JSON.stringify({ enabled: false, excludedProjects: ["/work/private"] });
		files[STORE] = saved;
		const autopilot = await load();

		readFailure = { code: "PERMISSION_DENIED", message: "refused" };
		await expect(autopilot.setAutopilot(true)).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
		expect(files[STORE]).toBe(saved);
		expect(autopilot.isAutopilotActive("/work/private")).toBe(false);

		readFailure = null;
		await expect(autopilot.setAutopilot(true)).resolves.toEqual({
			enabled: true,
			excludedProjects: ["/work/private"],
		});
	});

	it.each([
		["not JSON", "{ oops", null],
		["null", "null", null],
		["not text", "", { code: "INVALID_ARGUMENT", message: "not valid UTF-8" }],
	])("starts from off when the file is %s, and can be switched on again", async (_kind, text, failure) => {
		files[STORE] = text;
		readFailure = failure;
		const autopilot = await load();

		await expect(autopilot.autopilotSettings()).resolves.toEqual({ enabled: false, excludedProjects: [] });
		await expect(autopilot.setAutopilot(true)).resolves.toEqual({ enabled: true, excludedProjects: [] });
	});
});
