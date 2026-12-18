import { afterEach, beforeEach, expect, it, vi } from "vitest";

const files = vi.hoisted(() => ({
	createFolder: vi.fn(async (_folder: string) => {}),
	writeTextFile: vi.fn(async (_file: string, _text: string) => {}),
}));
const warm = vi.hoisted(() => vi.fn(async (_project: string) => {}));

vi.mock("@/platform/folders", () => ({ appTempPath: async () => "/tmp/app", ...files }));
vi.mock("@/platform/lint-bridge", () => ({
	ensureLintBridge: async () => ({ url: "http://127.0.0.1:1", token: "fake" }),
}));
vi.mock("@/shared/lib/linting/warm", () => ({ warmLintEngines: warm }));

async function load() {
	vi.resetModules();
	return (await import("@/shared/lib/agents/session-lint")).prepareSessionLint;
}

beforeEach(() => {
	vi.useFakeTimers();
	files.createFolder.mockClear();
	files.writeTextFile.mockClear();
	warm.mockClear();
});
afterEach(() => vi.useRealTimers());

it("writes the shared lint files once, however many agents start", async () => {
	const prepare = await load();
	const first = await prepare("claude", "/one");
	await prepare("claude", "/two");
	await prepare("codex", "/one");
	expect(files.createFolder).toHaveBeenCalledTimes(1);
	expect(files.writeTextFile).toHaveBeenCalledTimes(2);
	expect(first.args).toEqual([
		"--settings",
		"/tmp/app/lazify-agent-lint/claude-settings.json",
		"--append-system-prompt",
		expect.any(String),
	]);
	expect(first.env.LAZIFY_LINT_PROJECT).toBe("/one");
});

it("tries the files again after a failed write", async () => {
	const prepare = await load();
	files.writeTextFile.mockRejectedValueOnce(new Error("disk"));
	expect(await prepare("claude", "/one")).toEqual({ args: [], env: {} });
	expect((await prepare("claude", "/one")).args).toContain("--settings");
});

it("starts the language servers after the agent has had time to open", async () => {
	const prepare = await load();
	await prepare("claude", "/one");
	expect(warm).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(3_000);
	expect(warm).toHaveBeenCalledExactlyOnceWith("/one");
});
