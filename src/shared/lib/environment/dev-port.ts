import { isPortFree } from "@/platform/ports";

import type { ProjectReader } from "../stack-detection/project-reader";
import type { PackageManager } from "./scanner";

/**
 * Keeps a project's dev server off an occupied port.
 *
 * When the port a dev script would use is already listening, we step up by 1
 * until a free port is found and hand it to the tool through both the `PORT`
 * env var and an appended `--port` flag — between them that covers Vite, Next,
 * CRA, Nuxt, Angular and friends. When the base port is free, or the script is
 * not a recognised dev server, the launch is left exactly as-is.
 */

/** Script names we treat as "run the dev server". */
const DEV_SCRIPTS = new Set(["dev", "start", "serve"]);

/** Default listen ports per tool, used when the script does not name one. */
const FRAMEWORK_PORTS: Array<{ test: RegExp; port: number }> = [
	{ test: /\bvite\b/, port: 5173 },
	{ test: /\bastro\b/, port: 4321 },
	{ test: /\bnext\b/, port: 3000 },
	{ test: /\bnuxt\b/, port: 3000 },
	{ test: /\bremix\b/, port: 3000 },
	{ test: /\breact-scripts\b/, port: 3000 },
	{ test: /\bng\b[\s\S]*\bserve\b|@angular/, port: 4200 },
	{ test: /\bgatsby\b/, port: 8000 },
	{ test: /\bexpo\b/, port: 8081 },
	{ test: /\bvue-cli-service\b/, port: 8080 },
	{ test: /\bwebpack(-dev-server)?\b/, port: 8080 },
];

export interface DevPortInjection {
	/** Extra CLI args to forward to the script (empty when no change is needed). */
	extraArgs: string[];
	/** Extra env for the process (empty when no change is needed). */
	env: Record<string, string>;
}

const NO_INJECTION: DevPortInjection = { extraArgs: [], env: {} };

export { isPortFree };

/** First free port at or above `start`, stepping up by 1. */
export async function findFreePort(start: number, maxTries = 100): Promise<number> {
	let port = start;
	for (let attempt = 0; attempt < maxTries; attempt += 1) {
		if (await isPortFree(port)) return port;
		port += 1;
	}
	return start;
}

/**
 * Waits until every port is actually released. Killing the process group is not
 * quite enough on its own: the listener can outlive the process by a beat, and
 * rebinding in that window is what produces "address already in use".
 */
export async function waitForPortsFree(ports: number[], timeoutMs = 5000): Promise<void> {
	if (ports.length === 0) return;

	const deadline = Date.now() + timeoutMs;

	while (Date.now() < deadline) {
		const free = await Promise.all(ports.map((port) => isPortFree(port)));
		if (free.every(Boolean)) return;

		await new Promise((resolve) => setTimeout(resolve, 150));
	}
}

async function readScriptCommand(project: ProjectReader, scriptName: string): Promise<string> {
	try {
		const raw = JSON.parse((await project.readText("package.json")) ?? "") as {
			scripts?: Record<string, string>;
		};
		return raw.scripts?.[scriptName] ?? "";
	} catch {
		return "";
	}
}

function explicitPort(command: string): number | null {
	const match = /(?:--port[=\s]+|(?:^|\s)-p\s+|(?:^|\s)PORT=)(\d{2,5})/.exec(command);
	return match ? Number(match[1]) : null;
}

/** The port a dev script would use, or null when it cannot be determined. */
export function resolveBasePort(command: string): number | null {
	const explicit = explicitPort(command);
	if (explicit !== null) return explicit;
	return FRAMEWORK_PORTS.find(({ test }) => test.test(command))?.port ?? null;
}

/**
 * Works out whether a dev script needs its port bumped, and how to launch it.
 * Returns empty extras when no change is needed, so callers can spread blindly.
 */
export async function resolveDevPortInjection(
	project: ProjectReader,
	scriptName: string,
	packageManager: PackageManager,
): Promise<DevPortInjection> {
	if (!DEV_SCRIPTS.has(scriptName)) return NO_INJECTION;

	const basePort = resolveBasePort(await readScriptCommand(project, scriptName));
	if (basePort === null) return NO_INJECTION;
	if (await isPortFree(basePort)) return NO_INJECTION;

	const freePort = await findFreePort(basePort + 1);
	const portArgs = ["--port", String(freePort)];

	return {
		// npm needs `--` to forward args to the underlying tool; yarn forwards directly.
		extraArgs: packageManager === "npm" ? ["--", ...portArgs] : portArgs,
		env: { PORT: String(freePort) },
	};
}
