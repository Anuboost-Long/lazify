import { resolveDevPortInjection } from "@/shared/lib/environment/dev-port";
import {
	isDjangoScript,
	listDjangoScripts,
	resolveDjangoLaunch,
	waitForDjangoPortFree,
} from "@/shared/lib/environment/django-runner";
import {
	isDotnetScript,
	listDotnetScripts,
	resolveDotnetLaunch,
	waitForDotnetPortsFree,
} from "@/shared/lib/environment/dotnet-runner";
import { buildProcessTree, getDescendantPids, scanListeningPorts } from "@/shared/lib/environment/ports";
import { choosePackageManager } from "@/shared/lib/environment/scanner";
import {
	findSubProjects,
	splitScriptKey,
	subProjectScriptKey,
	type SubProject,
} from "@/shared/lib/environment/sub-projects";
import type { PtySession } from "@/shared/types/sessions";

import { clearAttentionOnSubmit, codexSessionIdsFor, isAgentRun, isHiddenRun, isWaiting } from "./agents";
import { projectReader } from "./folders";
import { killPty, listPtySessions, ptyWrite as writeToPty, startPty } from "./terminal";
import { trackUnsentText } from "./unsent-text";

export { onPtyData, onScriptStatus, ptyBacklog, ptyResize } from "./terminal";
export type { PtyBacklog, PtyDataEvent } from "./terminal";

export interface ScriptLaunch {
	runId: string;
	ptyAvailable: boolean;
}

const sessionKilledListeners = new Set<(event: { runId: string }) => void>();

const folderPathOf = (projectPath: string, folder: string) => (folder ? `${projectPath}/${folder}` : projectPath);

async function listFolderScripts(
	folderPath: string,
	kinds: Pick<SubProject, "hasDotnet" | "hasDjango"> = { hasDotnet: true, hasDjango: true },
): Promise<Record<string, string>> {
	const project = projectReader(folderPath);
	const synthesised = {
		...(kinds.hasDotnet ? await listDotnetScripts(project) : {}),
		...(kinds.hasDjango ? await listDjangoScripts(project, folderPath) : {}),
	};
	const raw = await project.readText("package.json");
	if (raw === null) return synthesised;

	const packageJson = JSON.parse(raw.replace(/^\uFEFF/, "")) as Record<string, unknown>;
	return { ...((packageJson.scripts ?? {}) as Record<string, string>), ...synthesised };
}

export async function listScripts(projectPath: string): Promise<Record<string, string>> {
	const subProjects = await findSubProjects(projectReader(projectPath));
	if (subProjects.length < 2) return listFolderScripts(projectPath);

	const perSubProject = await Promise.all(
		subProjects.map(async (subProject) => {
			const scripts = await listFolderScripts(folderPathOf(projectPath, subProject.folder), subProject);

			return Object.entries(scripts).map(([name, command]) => [subProjectScriptKey(subProject.folder, name), command]);
		}),
	);

	return Object.fromEntries(perSubProject.flat());
}

async function launchScript(projectPath: string, scriptKey: string, cols: number, rows: number): Promise<ScriptLaunch> {
	const { folder, name: scriptName } = splitScriptKey(scriptKey);
	const folderPath = folderPathOf(projectPath, folder);
	const project = projectReader(folderPath);
	const djangoLaunch = await resolveDjangoLaunch(project, folderPath, scriptName);
	if (djangoLaunch) {
		const runId = await startPty({ ...djangoLaunch, projectPath, scriptName: scriptKey, cols, rows });
		return { runId, ptyAvailable: true };
	}

	const dotnetLaunch = await resolveDotnetLaunch(project, scriptName);
	const packageManager = await choosePackageManager(project);
	const { extraArgs, env } = dotnetLaunch
		? { extraArgs: [] as string[], env: {} as Record<string, string> }
		: await resolveDevPortInjection(project, scriptName, packageManager);
	const command = dotnetLaunch?.command ?? packageManager;
	const args = dotnetLaunch
		? dotnetLaunch.args
		: [...(packageManager === "yarn" ? [scriptName] : ["run", scriptName]), ...extraArgs];

	const runId = await startPty({ command, args, cwd: folderPath, projectPath, scriptName: scriptKey, cols, rows, env });
	return { runId, ptyAvailable: true };
}

export function runScript(projectPath: string, scriptName: string, cols = 220, rows = 50): Promise<ScriptLaunch> {
	return launchScript(projectPath, scriptName, cols, rows);
}

export async function stopScript(runId: string): Promise<void> {
	await killPty(runId);
	for (const listener of sessionKilledListeners) listener({ runId });
}

export async function restartScript(
	runId: string,
	projectPath: string,
	scriptKey: string,
	cols = 220,
	rows = 50,
): Promise<ScriptLaunch> {
	await killPty(runId);

	const { folder, name } = splitScriptKey(scriptKey);

	if (isDotnetScript(name)) {
		await waitForDotnetPortsFree(projectReader(folderPathOf(projectPath, folder)));
	}

	if (isDjangoScript(name)) {
		await waitForDjangoPortFree();
	}

	return launchScript(projectPath, scriptKey, cols, rows);
}

export function ptyWrite(runId: string, data: string): void {
	clearAttentionOnSubmit(runId, data);
	trackUnsentText(runId, data);
	writeToPty(runId, data);
}

export async function listSessions(): Promise<PtySession[]> {
	const all = await listPtySessions();
	const hidden = await Promise.all(all.map((session) => isHiddenRun(session.runId)));
	const sessions = all.filter((_session, index) => !hidden[index]);
	if (sessions.length === 0) return [];

	const [ports, tree, codexIds] = await Promise.all([
		scanListeningPorts(),
		buildProcessTree(),
		codexSessionIdsFor(sessions).catch(() => new Map<string, string>()),
	]);

	return Promise.all(
		sessions.map(async (session) => {
			const descendants = getDescendantPids(session.pid, tree);

			return {
				...session,
				sessionId: session.sessionId ?? codexIds.get(session.runId),
				ports: ports
					.filter((port) => descendants.has(port.pid))
					.map((port) => ({ port: port.port, command: port.command, address: port.address })),
				waiting: await isWaiting(session.runId),
				isAgent: await isAgentRun(session.runId),
			};
		}),
	);
}

export function onSessionKilled(callback: (event: { runId: string }) => void): () => void {
	sessionKilledListeners.add(callback);

	return () => {
		sessionKilledListeners.delete(callback);
	};
}
