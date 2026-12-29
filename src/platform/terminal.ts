import { desktop } from "@chain/sdk";
import type { ChainError, TerminalSession } from "@chain/sdk";

import type { ScriptStatusEvent } from "@/shared/types/sessions";

import { withSessionPath } from "./session-path";

export interface PtyDataEvent {
	runId: string;
	data: string;
	seq?: number;
}

export interface PtyBacklog {
	data: string;
	seq: number;
}

export interface PtySessionInfo {
	runId: string;
	scriptName: string;
	projectPath: string;
	projectName: string;
	pid: number;
	startedAt: string;
	sessionId?: string;
}

export interface StartPtyOptions {
	command: string;
	args: string[];
	cwd: string;
	/** The project the run belongs to, when that is not its working folder. */
	projectPath?: string;
	scriptName: string;
	cols?: number;
	rows?: number;
	env?: Record<string, string>;
	tags?: Record<string, string>;
	beforeStart?: () => import("@/shared/lib/agents/launch-extras").LaunchExtras;
}

const RUN_ID_PREFIX = "pty-";

const runIdOf = (sessionId: string) => `${RUN_ID_PREFIX}${sessionId}`;
const sessionIdOf = (runId: string) => runId.slice(RUN_ID_PREFIX.length);

const isNotFound = (error: unknown) => (error as Partial<ChainError> | null)?.code === "NOT_FOUND";

const statusListeners = new Set<(event: ScriptStatusEvent) => void>();

const emitStatus = (event: ScriptStatusEvent) => {
	for (const listener of statusListeners) listener(event);
};

const scriptNameOf = (session: TerminalSession) => session.metadata.scriptName ?? session.label;

/** Sessions a "running" status has been sent for, or that were already there when the page loaded. */
const announced = new Set<string>();
/** Exits that arrived before their session's start was answered, held until it is. */
const earlyExits = new Map<string, number | null>();
let unansweredStarts = 0;

function handleExit(sessionId: string, code: number | null) {
	if (unansweredStarts > 0 && !announced.has(sessionId)) {
		earlyExits.set(sessionId, code);
		return;
	}

	announced.delete(sessionId);
	void forgetExited(sessionId, code);
}

function announceStart(sessionId: string, scriptName: string) {
	announced.add(sessionId);
	emitStatus({ runId: runIdOf(sessionId), scriptName, status: "running", exitCode: null });

	const code = earlyExits.get(sessionId);
	if (code === undefined) return;

	earlyExits.delete(sessionId);
	handleExit(sessionId, code);
}

async function forgetExited(sessionId: string, code: number | null) {
	const session = (await desktop.terminal.list()).find((candidate) => candidate.id === sessionId);

	if (session) {
		emitStatus({
			runId: runIdOf(sessionId),
			scriptName: scriptNameOf(session),
			status: code === 0 ? "done" : "error",
			exitCode: code,
		});
	}

	await desktop.terminal.remove(sessionId);
}

let tracking: Promise<void> | null = null;
let listeningForExits = false;

function trackExits() {
	tracking ??= (async () => {
		if (!listeningForExits) {
			desktop.terminal.onExit((sessionId, exit) => handleExit(sessionId, exit.code));
			listeningForExits = true;
		}

		const sessions = await desktop.terminal.list();
		for (const session of sessions) if (!session.exit) announced.add(session.id);
		await Promise.all(sessions.filter((session) => session.exit).map((session) => desktop.terminal.remove(session.id)));
	})().catch((error: unknown) => {
		tracking = null;
		throw error;
	});

	return tracking;
}

export async function startPty({
	command,
	args,
	cwd,
	projectPath = cwd,
	scriptName,
	cols = 220,
	rows = 50,
	env = {},
	tags = {},
	beforeStart,
}: StartPtyOptions): Promise<string> {
	await trackExits();

	// Redeem session-only options after asynchronous setup, immediately before dispatch.
	const extra = beforeStart?.();
	unansweredStarts += 1;
	const starting = desktop.terminal.start({
		command,
		args: extra ? [...args, ...extra.args] : args,
		cwd,
		env: withSessionPath(extra ? { ...env, ...extra.env } : env),
		cols,
		rows,
		label: scriptName,
		metadata: { ...tags, scriptName, projectPath },
	});
	const session = await starting.finally(() => {
		unansweredStarts -= 1;
	});

	announceStart(session.id, scriptName);
	return runIdOf(session.id);
}

export async function listPtySessions(): Promise<PtySessionInfo[]> {
	await trackExits();

	return (await desktop.terminal.list())
		.filter((session) => session.exit === null)
		.map((session) => {
			const projectPath = session.metadata.projectPath ?? session.cwd ?? "";

			return {
				runId: runIdOf(session.id),
				scriptName: scriptNameOf(session),
				projectPath,
				projectName: projectPath.slice(projectPath.lastIndexOf("/") + 1),
				pid: session.pid ?? 0,
				startedAt: new Date(session.startedAtMs).toISOString(),
				sessionId: session.metadata.sessionId,
			};
		});
}

export async function ptySessionTags(): Promise<Map<string, Record<string, string>>> {
	await trackExits();

	return new Map(
		(await desktop.terminal.list())
			.filter((session) => session.exit === null)
			.map((session) => [runIdOf(session.id), session.metadata]),
	);
}

export async function ptyBacklog(runId: string): Promise<PtyBacklog> {
	try {
		return await desktop.terminal.backlog(sessionIdOf(runId));
	} catch (error) {
		if (isNotFound(error)) return { data: "", seq: 0 };
		throw error;
	}
}

const unfinishedWrites = new Map<string, Promise<void>>();

/** One write at a time per terminal: Chain runs them on separate threads, which could swap two keystrokes. */
export function ptyWrite(runId: string, data: string): void {
	const write = () => desktop.terminal.write(sessionIdOf(runId), data).catch(() => undefined);
	const writing = (unfinishedWrites.get(runId)?.then(write) ?? write()).then(() => {
		if (unfinishedWrites.get(runId) === writing) unfinishedWrites.delete(runId);
	});

	unfinishedWrites.set(runId, writing);
}

export function ptyResize(runId: string, cols: number, rows: number): void {
	desktop.terminal.resize(sessionIdOf(runId), cols, rows).catch(() => undefined);
}

export async function killPty(runId: string): Promise<void> {
	// stopScript announces removal only after the SDK confirms termination.
	try {
		await desktop.terminal.kill(sessionIdOf(runId));
	} catch (error) {
		// Forgotten once it exits, so a run that ended on its own is already stopped.
		if (!isNotFound(error)) throw error;
	}
}

export function onPtyData(callback: (event: PtyDataEvent) => void): () => void {
	return desktop.terminal.onOutput(({ sessionId, data, seq }) => callback({ runId: runIdOf(sessionId), data, seq }));
}

export function onScriptStatus(callback: (event: ScriptStatusEvent) => void): () => void {
	trackExits().catch(() => undefined);
	statusListeners.add(callback);

	return () => {
		statusListeners.delete(callback);
	};
}
