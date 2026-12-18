import { createFolder, deletePath, projectReader, writeTextFile } from "@/platform/folders";
import path from "@/shared/lib/path";

import { choosePackageManager } from "../../environment/scanner";
import { getTemplate, isToolStack } from "../harmonizer";
import type { ToolStack } from "../harmonizer";
import { forgetPreparedProject, getPreparedProject } from "../prepared-projects";
import type { PreparedProject } from "../prepared-projects";
import {
	buildTemplatePackageInstallPlan,
	loadTemplatePackageManifest,
	readProjectPackageJson,
	resolveManifestToLatest,
} from "../template-package-manifest";
import { installPackagesWithAutoFix } from "./installers";
import { resolveInsideProject } from "./paths";
import { materializePrepared } from "./prepare";
import type { FinalizeProjectPayload, WorkflowContext, WorkflowResult } from "./types";

/**
 * Step two of two: what the user chose in the picker, then install, then a
 * repository. Everything here used to run straight after creation, before
 * anyone could look at the tree.
 */
export async function finalizeProject(ctx: WorkflowContext, payload: FinalizeProjectPayload): Promise<WorkflowResult> {
	const workflowId = `finalize-${Date.now()}`;
	const prepared = getPreparedProject(payload.projectPath);

	if (!prepared) {
		throw new Error("That project is no longer waiting to be finished.");
	}

	const { projectPath } = prepared;
	const template = getTemplate(prepared.templateId);

	await applyPickerChoices(ctx, payload, prepared, workflowId);

	// Tier 1 finishes differently: a starter is a working app, so there is no
	// structure to reconcile and no manifest to apply — its own package.json is
	// the dependency list, and overlaying a synthesized tree here would
	// reintroduce exactly the drift the starter repos exist to remove.
	if (isToolStack(template.projectType)) {
		return finalizeToolProject(ctx, prepared, workflowId, template.projectType, payload.packages);
	}

	if (prepared.route === "starter") {
		return finalizeStarterProject(ctx, prepared, workflowId, payload.packages);
	}

	if (template.postInstallDependencies?.length) {
		ctx.emitProgress({
			workflowId,
			status: "running",
			step: "install-template-dependencies",
			message: "Installing template dependencies.",
		});

		const dependencyResult = await installPackagesWithAutoFix(ctx, {
			workflowId,
			packageManager: await choosePackageManager(projectReader(projectPath)),
			projectPath,
			packages: template.postInstallDependencies,
		});

		if (!dependencyResult.success) {
			ctx.emitProgress({
				workflowId,
				status: "error",
				step: "install-template-dependencies",
				message: "Project preparation succeeded, but template dependency installation failed.",
			});

			return {
				success: false,
				message: "Project preparation succeeded, but template dependency installation failed.",
				projectPath,
			};
		}
	}

	// The structure the user chose was applied to the real tree in
	// applyPickerChoices. Nothing synthesized is overlaid here any more.

	ctx.emitProgress({
		workflowId,
		status: "running",
		step: "resolve-package-versions",
		message: "Resolving latest compatible package versions from npm.",
	});

	const rawManifest = loadTemplatePackageManifest(template);
	const projectPackageJson = await readProjectPackageJson(projectPath);
	const packageManifest = await resolveManifestToLatest(rawManifest, {
		...projectPackageJson.dependencies,
		...projectPackageJson.devDependencies,
	});
	const packagePlan = buildTemplatePackageInstallPlan(packageManifest, projectPackageJson);

	if (packagePlan.versionMismatches.length > 0) {
		ctx.emitProgress({
			workflowId,
			status: "running",
			step: "package-version-check",
			message: `Detected ${String(packagePlan.versionMismatches.length)} package version mismatch(es). Leaving existing versions unchanged for now.`,
		});
	}

	if (packagePlan.dependencies.length > 0) {
		ctx.emitProgress({
			workflowId,
			status: "running",
			step: "install-manifest-dependencies",
			message: `Installing ${String(packagePlan.dependencies.length)} missing dependency package(s).`,
		});

		const dependencyResult = await installPackagesWithAutoFix(ctx, {
			workflowId,
			packageManager: await choosePackageManager(projectReader(projectPath)),
			projectPath,
			packages: packagePlan.dependencies,
			dev: false,
		});

		if (!dependencyResult.success) {
			ctx.emitProgress({
				workflowId,
				status: "error",
				step: "install-manifest-dependencies",
				message: "Project preparation succeeded, but runtime dependency installation failed.",
			});

			return {
				success: false,
				message: "Project preparation succeeded, but runtime dependency installation failed.",
				projectPath,
			};
		}
	}

	if (packagePlan.devDependencies.length > 0) {
		ctx.emitProgress({
			workflowId,
			status: "running",
			step: "install-manifest-dev-dependencies",
			message: `Installing ${String(packagePlan.devDependencies.length)} missing dev dependency package(s).`,
		});

		const devDependencyResult = await installPackagesWithAutoFix(ctx, {
			workflowId,
			packageManager: await choosePackageManager(projectReader(projectPath)),
			projectPath,
			packages: packagePlan.devDependencies,
			dev: true,
		});

		if (!devDependencyResult.success) {
			ctx.emitProgress({
				workflowId,
				status: "error",
				step: "install-manifest-dev-dependencies",
				message: "Project preparation succeeded, but dev dependency installation failed.",
			});

			return {
				success: false,
				message: "Project preparation succeeded, but dev dependency installation failed.",
				projectPath,
			};
		}
	}

	const chosenResult = await installChosenPackages(ctx, { workflowId, projectPath, packages: payload.packages });

	if (!chosenResult.success) return chosenResult;

	await materializePrepared(ctx, prepared);
	forgetPreparedProject(payload.projectPath);

	ctx.emitProgress({
		workflowId,
		status: "success",
		step: "complete",
		message: `Project created successfully at ${prepared.destinationPath}.`,
	});

	return {
		success: true,
		message: `Project created successfully at ${prepared.destinationPath}.`,
		projectPath: prepared.destinationPath,
	};
}

/**
 * Removes what the user unticked and creates the optional folders they asked
 * for. `required` is enforced here rather than only in the UI, because a
 * starter is verified green by CI as a whole and these are the files without
 * which it cannot build.
 */
export async function applyPickerChoices(
	ctx: WorkflowContext,
	payload: FinalizeProjectPayload,
	prepared: PreparedProject,
	workflowId: string,
): Promise<void> {
	const removals = (payload.removePaths ?? []).filter((relativePath) => !prepared.required.includes(relativePath));

	if (removals.length > 0) {
		ctx.emitProgress({
			workflowId,
			status: "running",
			step: "apply-structure",
			message: `Removing ${String(removals.length)} file(s) you unticked.`,
		});

		for (const relativePath of removals) {
			await deletePath(resolveInsideProject(prepared.projectPath, relativePath));
		}
	}

	for (const relativePath of payload.optionalFolderPaths ?? []) {
		const folderPath = resolveInsideProject(prepared.projectPath, relativePath);
		await createFolder(folderPath);
		// A .gitkeep so an empty folder the user asked for survives the commit.
		await writeTextFile(path.join(folderPath, ".gitkeep"), "");
	}
}

/** Tier 1 finish: install what the starter declares, then make it a repository. */
export async function finalizeStarterProject(
	ctx: WorkflowContext,
	prepared: PreparedProject,
	workflowId: string,
	packages?: string[],
): Promise<WorkflowResult> {
	const { projectPath } = prepared;

	ctx.emitProgress({
		workflowId,
		status: "running",
		step: "install-dependencies",
		message: "Installing the starter's dependencies.",
	});

	const installResult = await ctx.commandRunner.runCommand({
		command: await choosePackageManager(projectReader(projectPath)),
		args: ["install"],
		cwd: projectPath,
	});

	if (!installResult.success) {
		ctx.emitProgress({
			workflowId,
			status: "error",
			step: "install-dependencies",
			message: "Project preparation succeeded, but dependency installation failed.",
		});

		return {
			success: false,
			message: "Project preparation succeeded, but dependency installation failed.",
			projectPath,
		};
	}

	const chosenResult = await installChosenPackages(ctx, { workflowId, projectPath, packages });

	if (!chosenResult.success) return chosenResult;

	// The starter's history was dropped during provisioning, so without this the
	// project has no repository at all — worse than what the CLI tier produces.
	await initializeRepository(ctx, projectPath, workflowId);

	await materializePrepared(ctx, prepared);
	forgetPreparedProject(projectPath);

	const message = `Project created successfully at ${prepared.destinationPath}.`;
	ctx.emitProgress({ workflowId, status: "success", step: "complete", message });

	return { success: true, message, projectPath: prepared.destinationPath };
}

interface Step {
	command: string;
	args: string[];
}

/** `uv add --no-sync` skips the venv, whose absolute paths a move out of staging would break. */
const TOOL_STACK_STEPS: Record<ToolStack, { setup: Step[]; add: (packages: string[]) => Step[] }> = {
	python: {
		setup: [],
		add: (packages) => [{ command: "uv", args: ["add", "--no-sync", ...packages] }],
	},
	dotnet: {
		setup: [{ command: "dotnet", args: ["new", "gitignore"] }],
		add: (packages) => packages.map((name) => ({ command: "dotnet", args: ["add", "package", name] })),
	},
};

async function runSteps(ctx: WorkflowContext, steps: Step[], cwd: string) {
	for (const step of steps) {
		const result = await ctx.commandRunner.runCommand({ ...step, cwd });

		if (!result.success) return result;
	}

	return { success: true };
}

async function finalizeToolProject(
	ctx: WorkflowContext,
	prepared: PreparedProject,
	workflowId: string,
	stack: ToolStack,
	packages?: string[],
): Promise<WorkflowResult> {
	const { projectPath } = prepared;

	await runSteps(ctx, TOOL_STACK_STEPS[stack].setup, projectPath).catch(() => undefined);

	const chosenResult = await installChosenPackages(ctx, { workflowId, projectPath, packages, stack });

	if (!chosenResult.success) return chosenResult;

	await initializeRepository(ctx, projectPath, workflowId);
	await materializePrepared(ctx, prepared);
	forgetPreparedProject(projectPath);

	const message = `Project created successfully at ${prepared.destinationPath}.`;
	ctx.emitProgress({ workflowId, status: "success", step: "complete", message });

	return { success: true, message, projectPath: prepared.destinationPath };
}

async function installChosenPackages(
	ctx: WorkflowContext,
	input: { workflowId: string; projectPath: string; packages?: string[]; stack?: ToolStack },
): Promise<WorkflowResult> {
	const { workflowId, projectPath, packages = [], stack } = input;

	if (packages.length === 0) return { success: true, message: "", projectPath };

	ctx.emitProgress({
		workflowId,
		status: "running",
		step: "install-chosen-packages",
		message: `Installing ${packages.join(", ")}.`,
	});

	const result = stack
		? await runSteps(ctx, TOOL_STACK_STEPS[stack].add(packages), projectPath)
		: await installPackagesWithAutoFix(ctx, {
				workflowId,
				packageManager: await choosePackageManager(projectReader(projectPath)),
				projectPath,
				packages,
			});

	if (result.success) return { success: true, message: "", projectPath };

	const message = `Project preparation succeeded, but installing ${packages.join(", ")} failed.`;
	ctx.emitProgress({ workflowId, status: "error", step: "install-chosen-packages", message });

	return { success: false, message, projectPath };
}

/**
 * Best effort: a project that exists but is not a git repo is still usable,
 * so nothing here may turn a created project into a failed one. runCommand
 * rejects rather than resolving when a binary cannot be spawned, so the whole
 * sequence is wrapped rather than only its exit codes checked.
 */
export async function initializeRepository(
	ctx: WorkflowContext,
	projectPath: string,
	workflowId: string,
): Promise<void> {
	const steps = [
		["init", "--quiet"],
		["add", "-A"],
		["commit", "--quiet", "-m", "Initial commit"],
	];

	try {
		for (const args of steps) {
			const result = await ctx.commandRunner.runCommand({ command: "git", args, cwd: projectPath });

			if (!result.success) {
				break;
			}

			if (args === steps[steps.length - 1]) {
				return;
			}
		}
	} catch {
		// Falls through to the same notice as a non-zero exit.
	}

	ctx.emitProgress({
		workflowId,
		status: "running",
		step: "git-init",
		message: "Project created, but the git repository could not be initialized.",
	});
}
