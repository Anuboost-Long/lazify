import { errorMessage } from "@/platform/error-message";
import { execFile as execFileAsync } from "@/platform/exec";

import { GIT_LIST_BUFFER, parseStatus, STATUS_ARGS, type StatusEntry } from "./project-git-status";

/**
 * Write operations on a repository — staging, committing, pushing.
 *
 * Reading status lives in `project-git-status.ts`; this file only mutates.
 * Every command is run with `--` before user-supplied paths so a file named
 * like a flag cannot become one, and failures return git's own words rather
 * than a rewritten message, because git explains refusals better than we can.
 */

export interface GitActionResult {
	success: boolean;
	message: string;
}

function toResult(error: unknown): GitActionResult {
	const { stderr, stdout } = (error ?? {}) as { stderr?: string; stdout?: string };
	// "Nothing to commit" and merge conflicts are explained on stdout.
	const said = [stderr, stdout]
		.map((text) => text?.trim())
		.filter(Boolean)
		.join("\n");

	return {
		success: false,
		message: said || errorMessage(error, "Git command failed."),
	};
}

async function run(projectPath: string, args: string[]): Promise<GitActionResult> {
	try {
		await execFileAsync("git", args, { cwd: projectPath });

		return { success: true, message: "" };
	} catch (error) {
		return toResult(error);
	}
}

/**
 * Runs an action on paths as the status lists them: from the repository's root,
 * which can sit above the project, and literally, so `[id]` in a route's name
 * is not a pattern that also matches its neighbours.
 */
async function runOnPaths(root: string, args: string[], paths: string[]): Promise<GitActionResult> {
	return run(root, ["--literal-pathspecs", ...args, "--", ...paths]);
}

async function repositoryRoot(projectPath: string): Promise<string> {
	try {
		const { stdout } = await execFileAsync("git", ["rev-parse", "--show-toplevel"], { cwd: projectPath });

		return stdout.trim();
	} catch {
		return projectPath;
	}
}

export async function stageFiles(projectPath: string, paths: string[]): Promise<GitActionResult> {
	if (paths.length === 0) return { success: true, message: "" };

	return runOnPaths(await repositoryRoot(projectPath), ["add"], paths);
}

export async function unstageFiles(projectPath: string, paths: string[]): Promise<GitActionResult> {
	if (paths.length === 0) return { success: true, message: "" };

	const root = await repositoryRoot(projectPath);
	const restored = await runOnPaths(root, ["restore", "--staged"], paths);

	if (restored.success || (await run(root, ["rev-parse", "--verify", "--quiet", "HEAD"])).success) return restored;

	// Before the first commit there is nothing to restore the index from.
	return runOnPaths(root, ["rm", "--cached", "--force", "--quiet"], paths);
}

async function listChanges(root: string): Promise<StatusEntry[]> {
	try {
		const { stdout } = await execFileAsync("git", STATUS_ARGS, { cwd: root, maxBuffer: GIT_LIST_BUFFER });

		return parseStatus(stdout);
	} catch {
		return [];
	}
}

/**
 * Throws away local edits. Tracked files are restored from HEAD, a renamed one
 * under its old name; untracked ones have to be deleted outright, since there
 * is no version to restore to — which is why the caller must confirm before
 * this runs.
 */
export async function discardChanges(projectPath: string, paths: string[]): Promise<GitActionResult> {
	if (paths.length === 0) return { success: true, message: "" };

	const root = await repositoryRoot(projectPath);
	const changes = await listChanges(root);
	const listed = new Set(changes.map((change) => change.path));
	const chosen = changes.filter((change) => paths.includes(change.path));
	const untracked = new Set(chosen.filter((change) => change.stagedStatus === "?").map((change) => change.path));
	const oldNames = chosen.flatMap(({ stagedStatus, unstagedStatus, from }) =>
		from !== null && !listed.has(from) && `${stagedStatus}${unstagedStatus}`.includes("R") ? [from] : [],
	);
	const tracked = [...paths.filter((path) => !untracked.has(path)), ...oldNames];

	if (tracked.length > 0) {
		const restored = await runOnPaths(root, ["restore", "--staged", "--worktree", "--source=HEAD"], tracked);

		if (!restored.success) return restored;
	}

	if (untracked.size > 0) {
		return runOnPaths(root, ["clean", "-fd"], [...untracked]);
	}

	return { success: true, message: "" };
}

export async function commitChanges(projectPath: string, message: string): Promise<GitActionResult> {
	const trimmed = message.trim();

	if (!trimmed) return { success: false, message: "A commit message is required." };

	return run(projectPath, ["commit", "-m", trimmed]);
}

/**
 * Pushes the current branch. A branch with no upstream is published with
 * `-u origin <branch>`, which is the only way the first push of a new branch
 * can succeed — git itself suggests exactly this.
 */
export async function pushCurrentBranch(projectPath: string): Promise<GitActionResult> {
	const first = await run(projectPath, ["push"]);

	if (first.success) return first;

	if (!/no upstream branch|set-upstream/i.test(first.message)) return first;

	try {
		const { stdout } = await execFileAsync("git", ["branch", "--show-current"], {
			cwd: projectPath,
		});
		const branch = stdout.trim();

		if (!branch) return first;

		return run(projectPath, ["push", "-u", "origin", branch]);
	} catch (error) {
		return toResult(error);
	}
}

/**
 * Pulls the current branch. `--no-edit` keeps a merge commit from opening an
 * editor, which there is no terminal here to answer. A branch git has no
 * tracking information for is retried against `origin <branch>` — the same
 * fallback push makes, and the only way an unpublished branch can pull at all.
 */
export async function pullCurrentBranch(projectPath: string): Promise<GitActionResult> {
	const first = await run(projectPath, ["pull", "--no-edit"]);

	if (first.success) return first;

	if (!/no tracking information|no remote repository specified/i.test(first.message)) {
		return first;
	}

	try {
		const { stdout } = await execFileAsync("git", ["branch", "--show-current"], {
			cwd: projectPath,
		});
		const branch = stdout.trim();

		if (!branch) return first;

		return run(projectPath, ["pull", "--no-edit", "origin", branch]);
	} catch (error) {
		return toResult(error);
	}
}
