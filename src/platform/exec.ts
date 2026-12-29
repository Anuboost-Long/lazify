import { desktop } from "@chain/sdk";
import type { ChainOs, ProcessExit, ProcessHandle } from "@chain/sdk";

import { withSessionPath } from "./session-path";

export interface ExecFileOptions {
	cwd?: string;
	env?: Record<string, string>;
	timeout?: number;
	maxBuffer?: number;
}

export interface ExecFileResult {
	stdout: string;
	stderr: string;
}

export class ExecFileError extends Error {
	constructor(
		message: string,
		readonly code: number | null,
		readonly killed: boolean,
		readonly stdout: string,
		readonly stderr: string,
	) {
		super(message);
		this.name = "ExecFileError";
	}
}

const DEFAULT_MAX_BUFFER = 1024 * 1024;

export async function execFile(
	command: string,
	args: string[],
	{ cwd, env, timeout, maxBuffer = DEFAULT_MAX_BUFFER }: ExecFileOptions = {},
): Promise<ExecFileResult> {
	let stdout = "";
	let stderr = "";
	let overflowed = false;
	let stop: (() => void) | undefined;

	const running: ProcessHandle = await desktop.processRunner.run(
		command,
		args,
		({ stream, data }) => {
			if (stream === "stdout") stdout += data;
			else stderr += data;

			if (!overflowed && stdout.length + stderr.length > maxBuffer) {
				overflowed = true;
				stop?.();
			}
		},
		{ cwd, env: withSessionPath(env) },
	);

	// A program that outlives being killed never reports an exit, so its caller is answered without one.
	const unstoppable = new Promise<ProcessExit>((resolve) => {
		stop = () => void running.kill().catch(() => resolve({ code: null, killed: true }));
	});
	if (overflowed) stop?.();

	const timer = timeout ? setTimeout(() => stop?.(), timeout) : undefined;
	const exit = await Promise.race([running.exited, unstoppable]);
	clearTimeout(timer);

	if (exit.code === 0 && !exit.killed) return { stdout, stderr };

	throw new ExecFileError(`${command} ${failureOf(exit, overflowed)}`, exit.code, exit.killed, stdout, stderr);
}

/** Starts a program that is not Lazify's to stop: it keeps running after Lazify quits. */
export function launch(command: string, args: string[]): Promise<void> {
	return desktop.processRunner.launch(command, args);
}

function failureOf(exit: ProcessExit, overflowed: boolean) {
	if (overflowed) return "maxBuffer exceeded";
	if (exit.killed) return "timed out";

	return `exited with code ${exit.code}`;
}

let info: ReturnType<typeof desktop.platform.getInfo> | null = null;

const platformInfo = () => {
	info ??= desktop.platform.getInfo().catch((error: unknown) => {
		info = null;
		throw error;
	});
	return info;
};

export const currentOs = (): Promise<ChainOs> => platformInfo().then(({ os }) => os);

export const currentArch = () => platformInfo().then(({ arch }) => arch);

/**
 * `desktop.folders` has no file-mode option, so an owner-only file (a
 * secrets store) gets this afterward. Windows ACLs aren't POSIX mode bits,
 * so this is a POSIX-only extra, not the file's only protection.
 */
export async function restrictToOwner(filePath: string): Promise<void> {
	if ((await currentOs()) === "windows") return;

	await execFile("chmod", ["600", filePath]).catch(() => undefined);
}

const variables = new Map<string, Promise<string | null>>();

export function environmentVariable(name: string): Promise<string | null> {
	let value = variables.get(name);

	if (!value) {
		value = execFile("printenv", [name]).then(
			({ stdout }) => stdout.trim() || null,
			(error: unknown) => {
				// `printenv` answering "not set" is worth remembering; failing to run it is not.
				if (!(error instanceof ExecFileError)) variables.delete(name);
				return null;
			},
		);
		variables.set(name, value);
	}

	return value;
}

async function passing(test: "-f" | "-e", paths: string[]): Promise<Set<string>> {
	if (paths.length === 0) return new Set();

	const script = String.raw`for p; do [ ${test} "$p" ] && printf "%s\n" "$p"; done; exit 0`;
	const { stdout } = await execFile("/bin/sh", ["-c", script, "sh", ...paths]);

	return new Set(stdout.split("\n").filter(Boolean));
}

/** Which of `paths` are files, following links, in one process however many there are. */
export const existingFiles = (paths: string[]) => passing("-f", paths);

/** Which of `paths` exist as anything, in one process. Works outside every granted folder. */
export const existingPaths = (paths: string[]) => passing("-e", paths);

const GREP_BATCH = 500;

/** Which of `paths` contain `text` byte for byte, a few hundred files per process. */
export async function filesContaining(text: string, paths: string[]): Promise<Set<string>> {
	const batches: string[][] = [];
	for (let start = 0; start < paths.length; start += GREP_BATCH) batches.push(paths.slice(start, start + GREP_BATCH));

	const outputs = await Promise.all(
		batches.map((batch) =>
			execFile("grep", ["-l", "-F", "-e", text, "--", ...batch], { maxBuffer: 16 * 1024 * 1024 }).then(
				({ stdout }) => stdout,
				// 1: nothing matched; 2: a file couldn't be read, but the matches are still listed.
				(error: unknown) => (error instanceof ExecFileError ? error.stdout : ""),
			),
		),
	);

	return new Set(outputs.flatMap((output) => output.split("\n")).filter(Boolean));
}

export function pathExistsOnDisk(path: string): Promise<boolean> {
	return execFile("test", ["-e", path]).then(
		() => true,
		() => false,
	);
}
