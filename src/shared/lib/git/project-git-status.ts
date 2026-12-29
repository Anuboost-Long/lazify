import { errorMessage } from "@/platform/error-message";
import { execFile as execFileAsync } from "@/platform/exec";
import type { ProjectGitStatusResult } from "@/shared/types/git";

export function getStatusLabel(stagedStatus: string, unstagedStatus: string) {
	const codes = `${stagedStatus}${unstagedStatus}`;

	if (codes.includes("?")) {
		return "Untracked";
	}

	if (codes.includes("U")) {
		return "Unmerged";
	}

	if (codes.includes("A")) {
		return "Added";
	}

	if (codes.includes("D")) {
		return "Deleted";
	}

	if (codes.includes("R")) {
		return "Renamed";
	}

	if (codes.includes("C")) {
		return "Copied";
	}

	if (codes.includes("M")) {
		return "Modified";
	}

	return "Changed";
}

export interface StatusEntry {
	path: string;
	/** The path it was renamed or copied from. */
	from: string | null;
	stagedStatus: string;
	unstagedStatus: string;
}

/** Room for tens of thousands of paths; at `execFile`'s default a large status fails outright. */
export const GIT_LIST_BUFFER = 64 * 1024 * 1024;

/**
 * -uall: without it git collapses an untracked directory into a single "dir/"
 * entry, which the tree then draws as one mysterious file. -z: without it git
 * quotes and escapes any path holding a space, a quote or a non-Latin letter.
 */
export const STATUS_ARGS = ["status", "--porcelain=v1", "-uall", "-z"];

export function parseStatus(stdout: string): StatusEntry[] {
	const fields = stdout.split("\0");
	const entries: StatusEntry[] = [];

	for (let index = 0; index < fields.length; index += 1) {
		const field = fields[index];
		if (!field) continue;

		const [stagedStatus, unstagedStatus] = field;
		const moved = /[RC]/.test(stagedStatus + unstagedStatus);
		if (moved) index += 1;

		entries.push({ path: field.slice(3), from: moved ? fields[index] : null, stagedStatus, unstagedStatus });
	}

	return entries;
}

export async function getProjectGitStatus(projectPath: string): Promise<ProjectGitStatusResult> {
	try {
		const repoRootResult = await execFileAsync("git", ["rev-parse", "--show-toplevel"], { cwd: projectPath });
		const repoRoot = repoRootResult.stdout.trim();

		const [branchResult, branchListResult, remoteResult, statusResult] = await Promise.all([
			execFileAsync("git", ["branch", "--show-current"], { cwd: projectPath }),
			execFileAsync("git", ["for-each-ref", "--format=%(refname:short)", "refs/heads"], { cwd: projectPath }),
			execFileAsync("git", ["remote", "get-url", "origin"], { cwd: projectPath }).catch(() => ({ stdout: "" })),
			execFileAsync("git", STATUS_ARGS, { cwd: projectPath, maxBuffer: GIT_LIST_BUFFER }),
		]);
		const branches = branchListResult.stdout
			.split("\n")
			.map((line) => line.trim())
			.filter(Boolean);

		const entries = parseStatus(statusResult.stdout).map(({ path, stagedStatus, unstagedStatus }) => ({
			path,
			absolutePath: `${repoRoot}/${path}`,
			stagedStatus,
			unstagedStatus,
			statusLabel: getStatusLabel(stagedStatus, unstagedStatus),
		}));

		return {
			projectPath,
			repoRoot,
			remoteUrl: remoteResult.stdout.trim() || null,
			branch: branchResult.stdout.trim() || null,
			branches,
			isGitRepo: true,
			hasUncommittedChanges: entries.length > 0,
			entries,
		};
	} catch {
		return {
			projectPath,
			repoRoot: null,
			remoteUrl: null,
			branch: null,
			branches: [],
			isGitRepo: false,
			hasUncommittedChanges: false,
			entries: [],
		};
	}
}

export interface GitCheckoutResult {
	success: boolean;
	/** git's own stderr on failure — it explains the refusal better than we can. */
	message: string;
}

/**
 * Switches the working tree to another branch.
 *
 * Nothing is stashed or forced: git refuses the checkout when local changes
 * would be overwritten, and that refusal is passed straight through so the
 * user can decide what to do rather than silently losing work.
 *
 * The `--` keeps the name a branch: without it, a branch that no longer exists
 * but shares its name with a file or folder has that path overwritten instead.
 */
export async function checkoutProjectBranch(projectPath: string, branch: string): Promise<GitCheckoutResult> {
	try {
		await execFileAsync("git", ["checkout", branch, "--"], { cwd: projectPath });

		return { success: true, message: "" };
	} catch (error) {
		const stderr =
			typeof error === "object" && error !== null && "stderr" in error
				? String((error as { stderr: unknown }).stderr).trim()
				: "";

		if (stderr === `fatal: invalid reference: ${branch}`) {
			return { success: false, message: `error: pathspec '${branch}' did not match any file(s) known to git` };
		}

		return {
			success: false,
			message: stderr || errorMessage(error, "Unable to switch branch."),
		};
	}
}
