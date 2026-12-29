import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeFolders } from "../../../platform/node-folders";

vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));
vi.mock("@/platform/exec", () => import("../../../platform/node-exec"));

const { collectScanFiles } = await import("@/shared/lib/linting/scan/source-files");
const { describeFixTask } = await import("@/shared/lib/linting/fix-task");
const { projectRelative } = await import("@/shared/lib/linting/relative-path");

let project = "";
beforeEach(() => {
	project = fs.mkdtempSync(path.join(os.tmpdir(), "lazify-scan-"));
});
afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

describe("scanning during a merge conflict", () => {
	it("reads a conflicted file once", async () => {
		const git = (...args: string[]) =>
			execFileSync("git", ["-c", "user.name=T", "-c", "user.email=t@t", ...args], { cwd: project, stdio: "ignore" });
		const commit = (text: string) => {
			fs.writeFileSync(path.join(project, "a.ts"), text);
			git("add", "-A");
			git("commit", "--quiet", "-m", text);
		};
		git("init", "--quiet", "-b", "main");
		commit("base");
		git("checkout", "--quiet", "-b", "other");
		commit("theirs");
		git("checkout", "--quiet", "main");
		commit("ours");
		expect(() => git("merge", "other")).toThrow();

		expect((await collectScanFiles(project)).files).toEqual([path.join(project, "a.ts")]);
	});
});

it("keeps code that holds a Markdown fence inside its own block", () => {
	const snippet = "const help = `\n```ts\nrun()\n```\n`;";
	const task = describeFixTask({
		projectPath: "/p",
		findings: [
			{
				filePath: "/p/a.ts",
				snippet,
				snippetStartLine: 1,
				diagnostic: {
					source: "sonarlint",
					rule: "sonarlint/S1",
					code: "S1",
					message: "Bad",
					url: null,
					line: 1,
					column: 1,
					endLine: 1,
					endColumn: 2,
				},
			},
		],
	});

	expect(task?.notes).toContain(`\`\`\`\`ts\n${snippet}\n\`\`\`\``);
});

it("names a file in a folder that starts with two dots from the project, not from the disk", () => {
	expect(projectRelative("/p", "/p/..config/a.ts")).toBe("..config/a.ts");
	expect(projectRelative("/p", "/other/a.ts")).toBe("/other/a.ts");
});
