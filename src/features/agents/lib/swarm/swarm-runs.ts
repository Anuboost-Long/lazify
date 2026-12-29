import { onRunReplaced } from "@/shared/terminal";

import { clearLeaders, leaderFor, leadershipChanged, revokeLeader, type Leader } from "./swarm-leaders";
import { COMPLETION_MARKER, MAX_CONCURRENT_SWARMS, type LaunchedWorker, type SwarmWorker } from "./swarm-plan";
import { SwarmScreen } from "./swarm-screen";

export type WorkerState = "running" | "waiting" | "finished" | "failed" | "stopped" | "released";

export const BLOCKED_MARKER = "LAZIFY-SWARM-BLOCKED";

export const blockedRequest = (code: string) =>
	`\n\nBlocked signal: if you cannot continue without something outside your control, such as a file outside your scope, print one line made of the word ${BLOCKED_MARKER}, then a single space, then the code ${code}, then a single space and what you need and why, and stop. Print it only when you are truly blocked.`;

export type WorkerBlock = { need: string };

interface Run extends SwarmWorker {
	runId: string;
	workspaceId: string;
	state: WorkerState;
	stopping?: boolean;
	/** The lead has been told about this assignment's outcome. Re-armed by a follow-up. */
	noticed?: boolean;
	noticeTimer?: ReturnType<typeof setTimeout>;
	idleTimer?: ReturnType<typeof setTimeout>;
	lastActivity: number;
	output: string;
	/** Characters that scrolled out of `output`; a cursor is a count of characters since the start. */
	dropped: number;
	/** Set when the worker was asked to print an explicit completion line. */
	completionCode?: string;
	/** The worker's own claim that its task is done: what it printed, never inferred from idleness or exit. */
	completion: { summary: string; at: number } | null;
	blocked: WorkerBlock | null;
	/** The marker line being read; its text runs on until the next prompt or bullet row, or MAX_CAPTURE_CHARACTERS. */
	capture: { kind: "completion" | "blocked" } | null;
	terminal: SwarmScreen;
}

export interface TrackedSwarm {
	starting?: boolean;
	earlyExits?: Map<string, WorkerState>;
	summary?: string;
	leader?: Leader;
	formerLeaderRunId?: string;
	workspaceId: string;
	projectPath: string;
	operation: string;
	runIds: string[];
}

const KEPT_CHARACTERS = 200_000;
export const READ_PAGE_CHARACTERS = 8_000;
const STEP_CHARACTERS = 140;
const MAX_CAPTURE_CHARACTERS = 500;
const LIVE: WorkerState[] = ["running", "waiting"];

const runs = new Map<string, Run>();
const swarms = new Map<string, TrackedSwarm>();
const watchers = new Set<(workspaceId: string, blocked: boolean, done: boolean) => void>();
const noticeListeners = new Set<(notice: WorkerNotice) => void>();
const NOTICE_DELAY_MS = 1_000;
export const IDLE_NOTICE_MS = 60_000;
export const LATE_START_MS = 20_000;

export interface WorkerNotice {
	swarm: TrackedSwarm;
	workspaceId: string;
	runId: string;
	name: string;
	state: "reported" | "finished" | "failed" | "stopped" | "idle";
	quote: string;
}

export function onWorkerNotice(listener: (notice: WorkerNotice) => void) {
	noticeListeners.add(listener);
	return () => {
		noticeListeners.delete(listener);
	};
}
let stopWatching: (() => void) | null = null;

export function plainText(raw: string) {
	const screen = new SwarmScreen();
	screen.write(raw);
	const text = screen.text();
	screen.dispose();
	return text;
}

/** The screen is replaced, not appended to: a cursor is a count of characters since the start of the transcript. */
function showScreen(run: Run) {
	const full = run.terminal.text();
	const excess = Math.max(full.length - KEPT_CHARACTERS, 0);
	run.output = full.slice(excess);
	run.dropped = excess;
}

/** The code is private to this worker, so ordinary output can't match. */
const markerLine = (marker: string, code: string) =>
	new RegExp(`^[ \\t\u23FA\u25CF\u2022]*${marker}[ \\t]+${code}(?:[ \\t]+([^\\n]*))?\\n`, "m");

const BOUNDARY_ROW = /^[❯⏺●•✻✶✳✢]/;
const SENTENCE_END = /[.!?:)"'`]$/;

function readCapture(text: string) {
	const lines = text.split("\n").map((line) => line.trim());
	const boundary = lines.findIndex(
		(line, index) =>
			index > 0 &&
			(BOUNDARY_ROW.test(line) || (!line && index < lines.length - 1 && SENTENCE_END.test(lines[index - 1]))),
	);
	const joined = lines
		.slice(0, boundary < 0 ? undefined : boundary)
		.filter(Boolean)
		.join(" ");
	return {
		text: joined.slice(0, MAX_CAPTURE_CHARACTERS),
		closed: boundary >= 0 || joined.length >= MAX_CAPTURE_CHARACTERS,
	};
}

function lastMarker(run: Run, marker: string) {
	if (!run.completionCode) return null;
	return [...run.output.matchAll(new RegExp(markerLine(marker, run.completionCode), "gm"))].at(-1) ?? null;
}

function refreshCapture(run: Run) {
	const { capture } = run;
	const match = capture && lastMarker(run, capture.kind === "completion" ? COMPLETION_MARKER : BLOCKED_MARKER);
	if (!capture || !match) return;
	const start = match.index + match[0].length - 1 - (match[1]?.length ?? 0);
	const { text, closed } = readCapture(run.output.slice(start));
	if (capture.kind === "completion" && run.completion) run.completion.summary = text;
	if (capture.kind === "blocked") run.blocked = { need: text };
	if (closed) run.capture = null;
}

/** Finds the worker's explicit completion or blocked line. */
function noteCompletion(run: Run) {
	if (!run.completionCode || (run.completion && !run.capture)) return;
	let newlyBlocked = false;
	if (!run.completion) {
		const done = lastMarker(run, COMPLETION_MARKER);
		const block = done ? null : lastMarker(run, BLOCKED_MARKER);
		if (done || (block && !run.blocked)) {
			newlyBlocked = !done;
			run.blocked = newlyBlocked ? { need: "" } : null;
			if (done) run.completion = { summary: "", at: Date.now() };
			run.capture = { kind: done ? "completion" : "blocked" };
			invalidateSummary(run);
		}
	}
	refreshCapture(run);
	if (run.completion) {
		if (!run.capture) sendNotice(run, "reported");
		else run.noticeTimer ??= setTimeout(() => sendNotice(run, "reported"), NOTICE_DELAY_MS);
	}
	notifyChange(run.workspaceId, newlyBlocked);
}

function notifyChange(workspaceId: string, blocked = false, done = false) {
	for (const watcher of [...watchers]) watcher(workspaceId, blocked, done);
	announceSettling(workspaceId);
}

const settledListeners = new Set<(workspaceId: string) => void>();
const announcedSettled = new Set<string>();

export function onSwarmSettled(listener: (workspaceId: string) => void) {
	settledListeners.add(listener);
	return () => {
		settledListeners.delete(listener);
	};
}

function announceSettling(workspaceId: string) {
	const swarm = swarms.get(workspaceId);
	if (!swarm || !swarmSettled(swarm)) {
		announcedSettled.delete(workspaceId);
		return;
	}
	if (announcedSettled.has(workspaceId)) return;
	announcedSettled.add(workspaceId);
	for (const listener of [...settledListeners]) listener(workspaceId);
}

/** Workers that are still finished and idle once nothing in the swarm is running, blocked or stopping. */
export function closableWhenSettled(workspaceId: string) {
	const swarm = swarms.get(workspaceId);
	if (!swarm || !swarmSettled(swarm)) return [];
	return swarm.runIds.flatMap((id) => {
		const run = runOf(workspaceId, id);
		return run && closable(run) ? [run] : [];
	});
}

function noticeQuote(run: Run) {
	let quote = run.completion?.summary || currentStep(run) || "";
	for (const secret of [COMPLETION_MARKER, BLOCKED_MARKER, run.completionCode ?? ""])
		if (secret) quote = quote.replaceAll(secret, "");
	return quote
		.replace(/[\x00-\x1f\x7f-\x9f"]+/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 200);
}

/** A worker that asked to report went quiet without reporting or blocking: tell the lead once per quiet spell. */
function watchIdle(run: Run) {
	clearTimeout(run.idleTimer);
	run.idleTimer = undefined;
	const swarm = swarms.get(run.workspaceId);
	if (!run.completionCode || run.completion || run.blocked || !LIVE.includes(run.state) || !swarm) return;
	run.idleTimer = setTimeout(() => {
		if (runs.get(run.runId) !== run || run.completion || run.blocked || !LIVE.includes(run.state)) return;
		const notice = {
			swarm,
			workspaceId: run.workspaceId,
			runId: run.runId,
			name: run.name,
			state: "idle",
			quote: noticeQuote(run),
		} as const;
		for (const listener of [...noticeListeners]) listener(notice);
	}, IDLE_NOTICE_MS);
}

function sendNotice(run: Run, state: WorkerNotice["state"]) {
	clearTimeout(run.noticeTimer);
	run.noticeTimer = undefined;
	const swarm = swarms.get(run.workspaceId);
	if (run.noticed || !swarm || runs.get(run.runId) !== run) return;
	run.noticed = true;
	const notice = {
		swarm,
		workspaceId: run.workspaceId,
		runId: run.runId,
		name: run.name,
		state,
		quote: noticeQuote(run),
	};
	for (const listener of [...noticeListeners]) listener(notice);
	notifyChange(run.workspaceId, false, true);
}

/** A follow-up is a new assignment: its outcome needs its own notice. */
export function rearmNotice(run: Run) {
	clearTimeout(run.noticeTimer);
	run.noticeTimer = undefined;
	run.noticed = false;
	watchIdle(run);
	announcedSettled.delete(run.workspaceId);
}

/** Gives a worker a new assignment. The returned function puts the old one back, for a follow-up that never reached it. */
export function reassign(run: Run, code: string | undefined) {
	const { runId, completion, completionCode, blocked, capture, noticed } = run;
	run.completion = null;
	rearmNotice(run);
	run.completionCode = code;
	clearBlock(run);
	persistTracked();
	return () => {
		if (run.runId !== runId || run.completionCode !== code || run.completion) return;
		Object.assign(run, { completion, completionCode, blocked, capture, noticed });
		watchIdle(run);
		if (completion && !noticed) run.noticeTimer = setTimeout(() => sendNotice(run, "reported"), NOTICE_DELAY_MS);
		persistTracked();
		notifyChange(run.workspaceId);
	};
}

export const listSwarms = (leader: Leader | undefined) =>
	[...swarms.values()]
		.filter((swarm) => swarm.leader === leader && !swarm.starting)
		.map((swarm) => swarmReport(swarm.workspaceId));

function invalidateSummary(run: Run) {
	const swarm = swarms.get(run.workspaceId);
	if (!swarm?.summary) return;
	delete swarm.summary;
	leadershipChanged();
}

// The terminal can exit before start returns its ID. Keep only terminal
// outcomes for the lifetime of outstanding batches, never unrelated output.
function observeExit(id: string, state: WorkerState) {
	const run = runs.get(id);
	if (run) return endState(run, state);
	for (const swarm of swarms.values()) {
		const exits = swarm.earlyExits;
		if (exits && !exits.has(id)) exits.set(id, state);
	}
}

function endState(run: Run, state: WorkerState) {
	const ended = ["stopped", "finished", "failed", "released"].includes(run.state);
	if (ended && !(state === "released" && run.state !== "released")) return;
	run.state = state;
	clearTimeout(run.idleTimer);
	persistTracked();
	invalidateSummary(run);
	if (!run.stopping && (state === "finished" || state === "failed" || state === "stopped")) sendNotice(run, state);
	notifyChange(run.workspaceId);
}

function ingest(run: Run, data: string) {
	run.lastActivity = Date.now();
	run.terminal.write(data);
	showScreen(run);
	noteCompletion(run);
	if (run.state === "waiting") run.state = "running";
	watchIdle(run);
}

/** Listens to the sessions the swarm server started, from the moment the server starts. */
export function watchRuns() {
	if (stopWatching) return;
	const lazify = globalThis.lazify;
	const stops = [
		lazify.onPtyData((event) => {
			const run = runs.get(event.runId);
			if (run) ingest(run, event.data);
		}),
		lazify.onScriptStatus((event) => {
			if (event.status === "running") return;
			revokeLeader(event.runId);
			observeExit(event.runId, event.status === "done" && (event.exitCode ?? 0) === 0 ? "finished" : "failed");
		}),
		lazify.onSessionKilled((event) => {
			revokeLeader(event.runId);
			observeExit(event.runId, "stopped");
		}),
		lazify.onAgentAttention((event) => {
			const run = runs.get(event.runId);
			if (!run || !LIVE.includes(run.state)) return;
			run.state = event.waiting ? "waiting" : "running";
			notifyChange(run.workspaceId);
		}),
		onRunReplaced(({ fromRunId, toRunId }) => {
			revokeLeader(fromRunId);
			const run = runs.get(fromRunId);
			if (!run) return;
			// A failed restart can mean the old terminal refused to stop.
			// Only exit or confirmed kill establishes its terminal state.
			if (!toRunId || runs.has(toRunId) || leaderFor(toRunId)) return;
			invalidateSummary(run);
			delete run.stopping;
			// A replacement has received neither the old assignment nor its completion code.
			run.state = "running";
			run.completion = null;
			run.blocked = null;
			run.capture = null;
			run.completionCode = undefined;
			rearmNotice(run);
			run.output = "";
			run.dropped = 0;
			run.lastActivity = Date.now();
			runs.delete(fromRunId);
			run.runId = toRunId;
			run.terminal.dispose();
			run.terminal = new SwarmScreen();
			runs.set(toRunId, run);
			const swarm = swarms.get(run.workspaceId);
			if (swarm) swarm.runIds = swarm.runIds.map((id) => (id === fromRunId ? toRunId : id));
			persistTracked();
			notifyChange(run.workspaceId);
		}),
	];
	stopWatching = () => {
		for (const stop of stops) stop();
	};
}

const TRACKED_KEY = "lazify.swarm.tracked";

interface PersistedSwarm {
	workspaceId: string;
	projectPath: string;
	operation: string;
	leaderRunId?: string;
	workers: { runId: string; name: string; scope: string; completionCode?: string }[];
}

/**
 * Only what a reload needs to pick the workers back up: no leader, no token, no
 * access. A swarm is kept while any of its sessions is still live.
 */
export function persistTracked() {
	const records: PersistedSwarm[] = [...swarms.values()]
		.filter((swarm) => !swarm.starting && swarm.runIds.some((id) => LIVE.includes(runs.get(id)?.state ?? "stopped")))
		.map((swarm) => ({
			workspaceId: swarm.workspaceId,
			projectPath: swarm.projectPath,
			operation: swarm.operation,
			leaderRunId: swarm.leader?.runId ?? swarm.formerLeaderRunId,
			workers: swarm.runIds.flatMap((id) => {
				const run = runs.get(id);
				return run && LIVE.includes(run.state)
					? [{ runId: id, name: run.name, scope: run.scope, completionCode: run.completionCode }]
					: [];
			}),
		}));
	try {
		if (records.length) localStorage.setItem(TRACKED_KEY, JSON.stringify(records));
		else localStorage.removeItem(TRACKED_KEY);
	} catch {
		// Storage can be unavailable; tracking then simply does not survive a reload.
	}
}

function readPersisted(): PersistedSwarm[] {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(TRACKED_KEY) ?? "[]");
		return Array.isArray(parsed) ? (parsed as PersistedSwarm[]) : [];
	} catch {
		return [];
	}
}

/**
 * After a reload the sessions are still running but the in-memory swarm is gone.
 * Re-adopts the workers that are still live, without a leader, and replays their
 * terminal history so a completion line printed meanwhile is still seen.
 */
export async function resumeSwarms(isLive: (runId: string) => boolean, backlog: (runId: string) => Promise<string>) {
	const adopted: string[] = [];
	for (const record of readPersisted()) {
		if (swarms.has(record.workspaceId)) continue;
		const workers = record.workers.filter((worker) => isLive(worker.runId));
		if (!workers.length) continue;
		const tracked = trackSwarm(
			{ workspaceId: record.workspaceId, projectPath: record.projectPath, operation: record.operation },
			workers,
		);
		tracked.formerLeaderRunId = record.leaderRunId;
		adopted.push(...workers.map((worker) => worker.runId));
	}
	// Every swarm is tracked and watched before any history is awaited, so an exit
	// during a slow replay is seen instead of leaving a worker that looks running.
	watchRuns();
	for (const runId of adopted) {
		const run = runs.get(runId);
		if (!run) continue;
		const history = await backlog(runId).catch(() => "");
		if (runs.get(runId) === run && history) ingest(run, history);
	}
	persistTracked();
}

/**
 * Hands the leaderless swarms a leader used to own to the session that now leads
 * in its place. Only the run id is remembered, which grants nothing: this runs
 * after the user started access and chose to lead that exact session again.
 */
export function adoptSwarms(leader: Leader, formerRunId: string) {
	let adopted = 0;
	for (const swarm of swarms.values()) {
		if (swarm.leader || swarm.formerLeaderRunId !== formerRunId || swarm.projectPath !== leader.projectPath) continue;
		swarm.leader = leader;
		delete swarm.formerLeaderRunId;
		adopted++;
	}
	if (!adopted) return 0;
	leadershipChanged();
	persistTracked();
	return adopted;
}

/** Stops speaking for a leader without losing the workers it started: they are still sessions on screen. */
export function detachLeaders() {
	clearLeaders();
	for (const swarm of swarms.values()) {
		swarm.formerLeaderRunId = swarm.leader?.runId ?? swarm.formerLeaderRunId;
		delete swarm.leader;
	}
}

export function forgetRuns() {
	stopWatching?.();
	stopWatching = null;
	runs.clear();
	swarms.clear();
	clearLeaders();
}

export function registerWorker(swarm: TrackedSwarm, worker: LaunchedWorker) {
	const runId = worker.runId;
	if (!runId || runs.has(runId) || leaderFor(runId) || swarms.get(swarm.workspaceId) !== swarm) return null;
	const run: Run = {
		runId: runId,
		workspaceId: swarm.workspaceId,
		name: worker.name,
		scope: worker.scope,
		state: swarm.earlyExits?.get(runId) ?? "running",
		lastActivity: Date.now(),
		output: "",
		dropped: 0,
		completionCode: worker.completionCode,
		completion: null,
		blocked: null,
		capture: null,
		terminal: new SwarmScreen(),
	};
	runs.set(runId, run);
	swarm.runIds.push(runId);
	return run;
}

export function trackSwarm(swarm: Omit<TrackedSwarm, "runIds">, workers: LaunchedWorker[]) {
	const existing = swarms.get(swarm.workspaceId);
	if (existing && existing.leader !== swarm.leader) throw new Error("Workspace already owned.");
	const tracked: TrackedSwarm = { ...swarm, runIds: [] };
	if (existing) for (const id of existing.runIds) runs.delete(id);
	swarms.set(swarm.workspaceId, tracked);
	for (const worker of workers) if (worker.runId) registerWorker(tracked, worker);
	if (swarm.leader) leadershipChanged();
	notifyChange(swarm.workspaceId);
	persistTracked();
	return tracked;
}

export function hasMultipleWorkspaces(leader: Leader) {
	return [...swarms.values()].filter((swarm) => swarm.leader === leader).length > 1;
}

export const trackedSwarm = (workspaceId: string) => swarms.get(workspaceId) ?? null;

export const liveSwarmCount = () =>
	[...swarms.values()].filter(
		(swarm) => swarm.starting || swarm.runIds.some((id) => LIVE.includes(runs.get(id)?.state ?? "stopped")),
	).length;

export const atSwarmLimit = () => liveSwarmCount() >= MAX_CONCURRENT_SWARMS;

export function runOf(workspaceId: string, runId: string) {
	const run = runs.get(runId);
	return run?.workspaceId === workspaceId ? run : null;
}

const NOT_A_STEP =
	/^[❯›>⏺●•✻✶✳✢·\s]*$|for agents|for shortcuts|esc to interrupt|ctrl\+o|advisor tool|clau\.de|claude --resume/i;
const READABLE_WORDS = /[A-Za-z]{3,}/;

export function currentStep(run: Run) {
	if (run.completion) return null;
	const line = run.output
		.split("\n")
		.map((candidate) => candidate.trim())
		.reverse()
		.find((candidate) => !NOT_A_STEP.test(candidate) && READABLE_WORDS.test(candidate));
	return line ? line.slice(0, STEP_CHARACTERS) : null;
}

const completionOf = (run: Run) => (run.completion ? "reported" : run.completionCode ? "pending" : "not_requested");

/** Nothing more will happen: the worker said it is done, or its session ended. */
const settledRun = (run: Run) =>
	!run.stopping && !(run.blocked && LIVE.includes(run.state)) && (run.completion !== null || !LIVE.includes(run.state));

export const closable = (run: Run) =>
	!run.stopping && (reusable(run) || ["finished", "failed", "stopped"].includes(run.state));

export const reusable = (run: Run) => run.completion !== null && LIVE.includes(run.state) && !run.stopping;

export function workerReport(run: Run) {
	return {
		runId: run.runId,
		name: run.name,
		scope: run.scope,
		state: run.state,
		...(run.stopping ? { stopping: true } : {}),
		lastActivity: new Date(run.lastActivity).toISOString(),
		currentStep: currentStep(run),
		completion: completionOf(run),
		...(run.completion ? { completionSummary: run.completion.summary } : {}),
		...(run.blocked ? { blocked: run.blocked } : {}),
		...(reusable(run) ? { reusable: true } : {}),
	};
}

const swarmSettled = (swarm: TrackedSwarm) =>
	!swarm.starting &&
	swarm.runIds.every((id) => {
		const run = runOf(swarm.workspaceId, id);
		return !!run && settledRun(run);
	});

export function swarmReport(workspaceId: string) {
	const swarm = swarms.get(workspaceId);
	if (!swarm) return null;
	return {
		workspaceId,
		operation: swarm.operation,
		settled: swarmSettled(swarm),
		workers: swarm.runIds.flatMap((id) => {
			const run = runOf(workspaceId, id);
			return run ? [workerReport(run)] : [];
		}),
	};
}

/** Resolves when the swarm settles or a worker newly blocks; a swarm already settled resolves at once. */
export function waitForChange(workspaceId: string, timeoutMs: number, stopOnWorkerDone = false) {
	type Reason = "settled" | "blocked" | "worker_done" | "timeout";
	const isSettled = () => {
		const swarm = swarms.get(workspaceId);
		return !!swarm && swarmSettled(swarm);
	};
	if (isSettled()) return Promise.resolve<Reason>("settled");
	return new Promise<Reason>((resolve) => {
		const finish = (reason: Reason) => {
			clearTimeout(timer);
			watchers.delete(watcher);
			resolve(reason);
		};
		const watcher = (changed: string, blocked: boolean, done: boolean) => {
			if (changed !== workspaceId) return;
			if (isSettled()) finish("settled");
			else if (blocked) finish("blocked");
			else if (done && stopOnWorkerDone) finish("worker_done");
		};
		const timer = setTimeout(() => finish("timeout"), timeoutMs);
		watchers.add(watcher);
	});
}

/** Output from `since` (a cursor from an earlier read), or the latest page when omitted. Read-only. */
export function readRun(run: Run, since?: number) {
	const end = run.dropped + run.output.length;
	const from =
		since === undefined
			? Math.max(run.dropped, end - READ_PAGE_CHARACTERS)
			: Math.min(Math.max(since, run.dropped), end);
	const text = run.output.slice(from - run.dropped, from - run.dropped + READ_PAGE_CHARACTERS);
	const cursor = from + text.length;
	return {
		runId: run.runId,
		state: run.state,
		text,
		cursor,
		more: cursor < end,
		skipped: since !== undefined && since < run.dropped ? run.dropped - since : 0,
	};
}

export function clearBlock(run: Run) {
	if (run.blocked) run.blocked = null;
	if (run.capture?.kind === "blocked") run.capture = null;
}

export function markStopped(run: Run) {
	endState(run, "stopped");
}

export function markReleased(run: Run) {
	endState(run, "released");
}
