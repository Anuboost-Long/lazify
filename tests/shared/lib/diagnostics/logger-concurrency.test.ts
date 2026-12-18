import { afterEach, beforeEach, expect, it, vi } from "vitest";

const files = new Map<string, string>();
const links = new Map<string, string>();
const read = vi.fn(async (file: string) => files.get(links.get(file) ?? file) ?? null);
const write = vi.fn(async (file: string, text: string) => {
	files.set(links.get(file) ?? file, text);
});

vi.mock("@/platform/exec", () => ({}));
vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/fixture",
	createFolder: async () => {},
	pathExists: async (file: string) => files.has(file) || links.has(file),
	fileStat: async (file: string) => {
		if (links.has(file)) return { kind: "symlink", size: 0 };
		const text = files.get(file);
		if (text === undefined) throw { code: "NOT_FOUND" };
		return { kind: "file", size: new TextEncoder().encode(text).byteLength };
	},
	movePath: async (from: string, to: string) => {
		if (files.has(to) || links.has(to)) throw { code: "INVALID_ARGUMENT" };
		if (!files.has(from)) throw { code: "NOT_FOUND" };
		files.set(to, files.get(from)!);
		files.delete(from);
	},
	readTextFile: read,
	writeTextFile: write,
}));

const { getLogFilePath, logWarn, logError } = await import("@/shared/lib/diagnostics/logger");
const file = await getLogFilePath();

beforeEach(() => {
	files.clear();
	links.clear();
	read.mockReset();
	write.mockReset();
	vi.spyOn(console, "error").mockImplementation(() => {});
	vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
	vi.restoreAllMocks();
});

it.each([true, false])("preserves both concurrent records, warning first %s", async (warningFirst) => {
	files.set(file, "existing\n");
	const warn = () => logWarn("window", "notice");
	const error = () => logError("window", "fault");
	const calls = warningFirst ? [warn, error] : [error, warn];
	await Promise.all(calls.map((call) => call()));
	const lines = files.get(file)!.trimEnd().split("\n");
	expect(lines).toHaveLength(3);
	expect(lines[0]).toBe("existing");
	expect(lines[1]).toContain(warningFirst ? "notice" : "fault");
	expect(lines[2]).toContain(warningFirst ? "fault" : "notice");
});

it("continues queued and later writes after a rejected write", async () => {
	write.mockRejectedValueOnce(new Error("synthetic failure"));
	await Promise.all([logWarn("window", "lost"), logError("window", "queued")]);
	await logWarn("window", "later");
	expect(write).toHaveBeenCalledTimes(3);
	expect(files.get(file)).toMatch(/queued\n.*later\n$/);
	expect(files.get(file)).not.toContain("lost");
	expect(console.log).toHaveBeenCalledTimes(2);
	expect(console.error).toHaveBeenCalledOnce();
});

it("rotates between concurrent calls when the first crosses the cap", async () => {
	files.set(file, "x".repeat(2 * 1024 * 1024 - 1));
	await Promise.all([logWarn("window", "first"), logError("window", "second")]);
	expect(files.get(file + ".1")?.endsWith("first\n")).toBe(true);
	expect(files.get(file)?.endsWith("second\n")).toBe(true);
	expect(files.get(file)!.length).toBeLessThan(500);
});

const backup = file + ".1";
const cap = 2 * 1024 * 1024;

it("does not write through a backup symlink or truncate the current file", async () => {
	const full = "x".repeat(cap);
	files.set(file, full);
	files.set("/fixture/other", "untouched");
	links.set(backup, "/fixture/other");
	await logWarn("window", "blocked");
	expect(write).not.toHaveBeenCalled();
	expect(files.get(file) === full).toBe(true);
	expect(files.get("/fixture/other")).toBe("untouched");
});

it("keeps only the latest full generation across three rotations at the UTF-8 byte cap", async () => {
	for (const marker of ["a", "b", "c"]) {
		const full = marker + "é".repeat(cap / 2 - 1) + "\n";
		files.set(file, full);
		const first = logWarn("window", marker + " first");
		const second = logError("window", marker + " second");
		expect(console.log).toHaveBeenLastCalledWith(expect.stringContaining(marker + " first"));
		expect(console.error).toHaveBeenLastCalledWith(expect.stringContaining(marker + " second"));
		await Promise.all([first, second]);

		expect([...files.keys()].sort()).toEqual([file, backup]);
		expect(files.get(backup) === full).toBe(true);
		const current = files.get(file)!;
		expect(current.length).toBeLessThan(500);
		expect(current).toBe([console.log, console.error].map((fn) => vi.mocked(fn).mock.lastCall![0] + "\n").join(""));
	}
});

it.each(["read", "backup", "current"])("preserves the full current file on %s failure and retries", async (step) => {
	const full = "x".repeat(cap);
	files.set(file, full);
	files.set(backup, "older");
	const failure = new Error("synthetic failure");
	if (step === "read") read.mockRejectedValueOnce(failure);
	else {
		if (step === "current")
			write.mockImplementationOnce(async (path, text) => {
				files.set(path, text);
			});
		write.mockRejectedValueOnce(failure);
	}

	await expect(logError("window", "failed")).resolves.toBeUndefined();
	expect(console.error).toHaveBeenCalledWith(expect.stringContaining("failed"));
	expect(files.get(file) === full).toBe(true);
	expect(files.get(backup) === (step === "current" ? full : "older")).toBe(true);

	await logWarn("window", "retry");
	expect(files.get(backup) === full).toBe(true);
	expect(files.get(file)).toBe(vi.mocked(console.log).mock.lastCall![0] + "\n");
});
