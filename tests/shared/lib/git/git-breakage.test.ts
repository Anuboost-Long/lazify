import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GIT_ENV, makeRepo, useGitEnv } from "./git.scenarios";

const nodeExecFile = promisify(execFile);
const DEFAULT_MAX_BUFFER = 1024 * 1024;
const gate = vi.hoisted(() => ({ before: async (_args: string[]): Promise<void> => undefined }));

vi.mock("@/platform/exec", () => ({
	currentOs: async () => "macos",
	execFile: async (command: string, args: string[], options: { cwd?: string; maxBuffer?: number } = {}) => {
		await gate.before(args);
		return nodeExecFile(command, args, { maxBuffer: DEFAULT_MAX_BUFFER, ...options, encoding: "utf8" });
	},
}));

const appData = fs.mkdtempSync(path.join(os.tmpdir(), "lazify-app-data-"));
const session = new Map<string, string>();
vi.stubGlobal("sessionStorage", {
	getItem: (key: string) => session.get(key) ?? null,
	setItem: (key: string, value: string) => session.set(key, value),
});

vi.mock("@/platform/folders", () => ({
	appDataPath: async () => appData,
	pathExists: async (target: string) => fs.existsSync(target),
	createFolder: async (target: string) => void fs.mkdirSync(target, { recursive: true }),
	writeTextFile: async (target: string, text: string) => fs.writeFileSync(target, text),
	listFolderNames: async (target: string) => (fs.existsSync(target) ? fs.readdirSync(target) : []),
	deletePath: async (target: string) => fs.rmSync(target, { recursive: true, force: true }),
	readSmallText: async (file: string) => fs.readFileSync(file, "utf8"),
}));

useGitEnv();

const { checkoutProjectBranch, getProjectGitStatus } = await import("@/shared/lib/git/project-git-status");
const { commitChanges, discardChanges, pullCurrentBranch, stageFiles, unstageFiles } =
	await import("@/shared/lib/git/git-actions");
const { getFileDiff, getWorkingChanges } = await import("@/shared/lib/git/agent-changes");

let root = "";
const folders: string[] = [];

const git = (...args: string[]) =>
	execFileSync("/usr/bin/git", args, { cwd: root, encoding: "utf8", env: { ...process.env, ...GIT_ENV } });
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");
function write(file: string, contents: string, base = root) {
	fs.mkdirSync(path.dirname(path.join(base, file)), { recursive: true });
	fs.writeFileSync(path.join(base, file), contents);
}
function tempFolder() {
	const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lazify-plain-")));
	folders.push(folder);
	return folder;
}

beforeEach(() => {
	gate.before = async () => undefined;
	root = makeRepo();
	folders.push(root);
});
afterEach(() => {
	for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});
afterAll(() => fs.rmSync(appData, { recursive: true, force: true }));

const ODD_NAMES = ["my notes.md", 'say "hi".md', "ឯកសារ.md", "a -> b.md", "tab\there.md"];

describe("odd file names", () => {
	it.each(ODD_NAMES)("lists, stages, unstages and discards %j", async (name) => {
		write(name, "one\ntwo\n");

		const status = await getProjectGitStatus(root);
		expect(status.entries.map((entry) => [entry.path, entry.absolutePath])).toEqual([[name, `${root}/${name}`]]);
		expect(await getWorkingChanges(root)).toMatchObject([{ path: name, additions: 2, untracked: true }]);

		expect(await stageFiles(root, [name])).toEqual({ success: true, message: "" });
		expect(git("diff", "--cached", "--name-only", "-z")).toBe(`${name}\0`);
		expect(await unstageFiles(root, [name])).toEqual({ success: true, message: "" });
		expect(await discardChanges(root, [name])).toEqual({ success: true, message: "" });
		expect(fs.existsSync(path.join(root, name))).toBe(false);
	});

	it("counts the lines of an edited file with an odd name", async () => {
		write("ឯកសារ ថ្មី.md", "one\n");
		git("add", "-A");
		git("commit", "--quiet", "-m", "add");
		write("ឯកសារ ថ្មី.md", "one\ntwo\n");

		expect(await getWorkingChanges(root)).toMatchObject([{ path: "ឯកសារ ថ្មី.md", additions: 1, deletions: 0 }]);
	});

	it("counts the lines of a file renamed within its folder", async () => {
		write("src/long.ts", "1\n2\n3\n4\n5\n6\n7\n8\n");
		git("add", "-A");
		git("commit", "--quiet", "-m", "add");
		git("mv", "src/long.ts", "src/longer.ts");
		write("src/longer.ts", "1\n2\n3\n4\n5\n6\n7\n8\n9\n");

		expect(await getWorkingChanges(root)).toMatchObject([
			{ path: "src/longer.ts", statusLabel: "Renamed", additions: 1, deletions: 0 },
		]);
	});

	it("discards only the bracketed route file, not the files its name matches as a pattern", async () => {
		write("app/[id]/page.tsx", "old\n");
		write("app/i/page.tsx", "old\n");
		git("add", "-A");
		git("commit", "--quiet", "-m", "routes");
		write("app/[id]/page.tsx", "new\n");
		write("app/i/page.tsx", "keep me\n");

		expect((await discardChanges(root, ["app/[id]/page.tsx"])).success).toBe(true);

		expect(read("app/[id]/page.tsx")).toBe("old\n");
		expect(read("app/i/page.tsx")).toBe("keep me\n");
	});
});

describe("a project inside a larger repository", () => {
	it("discards the file that was listed, not its namesake in the project folder", async () => {
		write("web/README.md", "web\n");
		git("add", "-A");
		git("commit", "--quiet", "-m", "web");
		write("README.md", "root edit\n");
		write("web/README.md", "web edit\n");
		const project = path.join(root, "web");

		expect((await getProjectGitStatus(project)).entries.map((entry) => entry.path)).toEqual([
			"README.md",
			"web/README.md",
		]);
		expect((await discardChanges(project, ["README.md"])).success).toBe(true);

		expect(read("README.md")).toContain("# Demo");
		expect(read("web/README.md")).toBe("web edit\n");
	});

	it("stages, unstages and diffs by the listed path", async () => {
		write("web/page.ts", "one\n");
		const project = path.join(root, "web");

		expect(await stageFiles(project, ["web/page.ts"])).toEqual({ success: true, message: "" });
		expect(await unstageFiles(project, ["web/page.ts"])).toEqual({ success: true, message: "" });
		expect(await getFileDiff(project, "web/page.ts")).toContain("+one");
		expect(await getFileDiff(project, path.join(project, "page.ts"))).toContain("+one");
	});
});

describe("discarding and unstaging", () => {
	it("brings the old name back when a rename is discarded", async () => {
		git("mv", "src/old-name.ts", "src/new-name.ts");

		expect((await discardChanges(root, ["src/new-name.ts"])).success).toBe(true);

		expect(git("status", "--porcelain")).toBe("");
		expect(read("src/old-name.ts")).toBe("export {};\n");
	});

	it("unstages in a repository that has no commit yet", async () => {
		root = tempFolder();
		git("init", "--quiet", "-b", "main");
		write("first.txt", "hello\n");
		await stageFiles(root, ["first.txt"]);

		expect(await unstageFiles(root, ["first.txt"])).toEqual({ success: true, message: "" });
		expect(git("status", "--porcelain")).toBe("?? first.txt\n");
	});
});

describe("branches", () => {
	it("never overwrites files that share a deleted branch's name", async () => {
		write("README.md", "unsaved work\n");

		const result = await checkoutProjectBranch(root, "README.md");

		expect(result.success).toBe(false);
		expect(read("README.md")).toBe("unsaved work\n");
	});

	it("switches to a branch named like a folder", async () => {
		git("branch", "src");

		expect(await checkoutProjectBranch(root, "src")).toEqual({ success: true, message: "" });
	});

	it("lists no made-up branch while HEAD is detached", async () => {
		git("checkout", "--quiet", "--detach");

		expect((await getProjectGitStatus(root)).branches).toEqual(["feature", "main"]);
	});
});

describe("what git said", () => {
	it("says why a commit with nothing staged was refused", async () => {
		const result = await commitChanges(root, "Nothing here");

		expect(result.success).toBe(false);
		expect(result.message).toContain("nothing to commit");
	});

	it("names the conflict when a pull can't merge", async () => {
		const remote = tempFolder();
		git("clone", "--quiet", "--bare", root, remote);
		git("remote", "add", "origin", remote);
		git("fetch", "--quiet");
		git("branch", "--quiet", "--set-upstream-to=origin/main", "main");
		git("config", "pull.rebase", "false");
		write("README.md", "theirs\n");
		git("commit", "--quiet", "-am", "theirs");
		git("push", "--quiet", "origin", "main");
		git("reset", "--quiet", "--hard", "HEAD~1");
		write("README.md", "ours\n");
		git("commit", "--quiet", "-am", "ours");

		const result = await pullCurrentBranch(root);

		expect(result.success).toBe(false);
		expect(result.message).toContain("Merge conflict in README.md");
	});
});

describe("large and quiet repositories", () => {
	it("still reads a repository whose status is larger than a megabyte", async () => {
		const folder = "f".repeat(200);
		for (let index = 0; index < 5_500; index += 1) write(`${folder}/${index}`, "");

		const status = await getProjectGitStatus(root);

		expect(status.isGitRepo).toBe(true);
		expect(status.entries).toHaveLength(5_500);
	}, 60_000);

	it("shows no diff for a tracked file that hasn't changed", async () => {
		expect(await getFileDiff(root, "README.md")).toBe("");
	});
});

describe("a folder without git", () => {
	it("reports nothing changed when two views open it at once", async () => {
		const plain = tempFolder();
		write("index.js", "1\n", plain);
		gate.before = (args) => new Promise((resolve) => setTimeout(resolve, args.includes("add") ? 150 : 0));

		const [first, second] = await Promise.all([
			getWorkingChanges(plain),
			new Promise((resolve) => setTimeout(resolve, 80)).then(() => getWorkingChanges(plain)),
		]);

		expect(first).toEqual([]);
		expect(second).toEqual([]);
	});

	it("takes its baseline again when the first one was interrupted", async () => {
		const plain = tempFolder();
		write("index.js", "1\n", plain);
		gate.before = async (args) => {
			if (args.includes("commit")) throw new Error("stopped");
		};
		await getWorkingChanges(plain);
		gate.before = async () => undefined;

		expect(await getWorkingChanges(plain)).toEqual([]);
	});

	it("shows the first file added to an empty folder", async () => {
		const plain = tempFolder();
		expect(await getWorkingChanges(plain)).toEqual([]);
		write("index.js", "1\n", plain);

		expect(await getWorkingChanges(plain)).toMatchObject([{ path: "index.js", additions: 1 }]);
	});
});
