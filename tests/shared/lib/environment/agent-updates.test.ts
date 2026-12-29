import { beforeEach, describe, expect, it, vi } from "vitest";

const npm = vi.hoisted(() => ({ answer: "" as string | null, asked: [] as string[] }));

vi.mock("@/platform/exec", () => ({
	ExecFileError: class extends Error {},
	execFile: async (command: string, args: string[]) => {
		npm.asked.push([command, ...args].join(" "));
		if (npm.answer === null) throw new Error("offline");
		return { stdout: npm.answer, stderr: "" };
	},
}));

const { findTool } = await import("@/shared/lib/environment/tools");

const check = (name: string, version: string) => findTool(name)?.checkUpdate?.(version);

beforeEach(() => {
	npm.answer = "";
	npm.asked.length = 0;
});

describe("checking the AI tools for updates", () => {
	it.each([
		["claude", "@anthropic-ai/claude-code"],
		["codex", "@openai/codex"],
		["gemini", "@google/gemini-cli"],
		["copilot", "@github/copilot"],
	])("asks npm for the latest %s", async (name, npmPackage) => {
		npm.answer = "2.10.0\n";

		await expect(check(name, "2.9.0")).resolves.toEqual({ hasUpdate: true, latestVersion: "2.10.0", canCheck: true });
		expect(npm.asked.join("\n")).toContain(`npm view ${npmPackage}@latest version`);
	});

	it("says the installed version is current", async () => {
		npm.answer = "2.10.0\n";

		await expect(check("codex", "2.10.0")).resolves.toMatchObject({ hasUpdate: false, canCheck: true });
	});

	it("does not offer an older release as an update", async () => {
		npm.answer = "2.10.0\n";

		await expect(check("claude", "2.11.0")).resolves.toMatchObject({ hasUpdate: false, canCheck: true });
	});

	it.each([[""], [null]])("cannot check when npm answers %j", async (answer) => {
		npm.answer = answer;

		await expect(check("codex", "2.9.0")).resolves.toMatchObject({ canCheck: false });
	});

	it("lets Claude Code update the copy that is running", () => {
		expect(findTool("claude")?.update?.()).toBe("claude update");
	});
});
