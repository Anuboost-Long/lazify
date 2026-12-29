import { beforeEach, describe, expect, it, vi } from "vitest";

const run = vi.fn();
const getInfo = vi.fn();

vi.mock("@chain/sdk", () => ({ desktop: { processRunner: { run }, platform: { getInfo } } }));

const load = () => import("@/platform/exec");

const finished =
	(code: number, stdout = "") =>
	async (_command: string, _args: string[], onOutput: (chunk: { stream: string; data: string }) => void) => {
		if (stdout) onOutput({ stream: "stdout", data: stdout });
		return { kill: async () => undefined, exited: Promise.resolve({ code, killed: false }) };
	};

beforeEach(() => {
	run.mockReset();
	getInfo.mockReset();
	vi.resetModules();
});

describe("execFile", () => {
	it("passes awkward arguments through untouched", async () => {
		run.mockImplementation(finished(0, "ok"));
		const { execFile } = await load();
		const args = ['/work/it\'s "mine" $HOME/ខ្មែរ 项目/..', "--", "`x`"];

		await expect(execFile("git", args)).resolves.toEqual({ stdout: "ok", stderr: "" });
		expect(run.mock.calls[0][1]).toEqual(args);
	});

	it.each([
		["runs past its time limit", { timeout: 10 }, ""],
		["prints too much", { maxBuffer: 4 }, "too much output"],
	])("still answers when a program that %s can't be stopped", async (_when, options, stdout) => {
		run.mockImplementation(
			async (_command: string, _args: string[], onOutput: (chunk: { stream: string; data: string }) => void) => {
				if (stdout) onOutput({ stream: "stdout", data: stdout });
				return {
					kill: async () => {
						throw { code: "TIMEOUT", message: "still running" };
					},
					exited: new Promise(() => undefined),
				};
			},
		);
		const { execFile } = await load();

		const answer = await Promise.race([
			execFile("stuck", [], options).catch((error: unknown) => error),
			new Promise((resolve) => setTimeout(resolve, 200, "never answered")),
		]);

		expect(answer).toMatchObject({ name: "ExecFileError", code: null, killed: true });
	});
});

describe("what is remembered about the computer", () => {
	it("asks for the platform again after a failed answer", async () => {
		getInfo.mockRejectedValueOnce({ code: "NATIVE_FAILURE", message: "busy" }).mockResolvedValue({ os: "macos" });
		const { currentOs } = await load();

		await expect(currentOs()).rejects.toMatchObject({ code: "NATIVE_FAILURE" });
		await expect(currentOs()).resolves.toBe("macos");
	});

	it("reads a variable again when the program that reads it couldn't start", async () => {
		run.mockRejectedValueOnce({ code: "NATIVE_FAILURE", message: "too many processes" });
		run.mockImplementation(finished(0, "/Users/dev\n"));
		const { environmentVariable } = await load();

		await expect(environmentVariable("HOME")).resolves.toBeNull();
		await expect(environmentVariable("HOME")).resolves.toBe("/Users/dev");
	});

	it("remembers a variable that isn't set", async () => {
		run.mockImplementation(finished(1));
		const { environmentVariable } = await load();

		await expect(environmentVariable("NVM_DIR")).resolves.toBeNull();
		await expect(environmentVariable("NVM_DIR")).resolves.toBeNull();
		expect(run).toHaveBeenCalledOnce();
	});
});
