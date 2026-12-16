import { onRunReplaced } from "@/shared/terminal";

import { clearLeaders, leaderFor, leadershipChanged, revokeLeader, type Leader } from "./swarm-leaders";
import { COMPLETION_MARKER, MAX_CONCURRENT_SWARMS, type LaunchedWorker, type SwarmWorker } from "./swarm-plan";
import { SwarmTerminalText } from "./swarm-terminal-text";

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
	lastActivity: number;
	output: string;
	/** Characters that scrolled out of `output`; a cursor is a count of characters since the start. */
	dropped: number;
	/** Set when the worker was asked to print an explicit completion line. */
	completionCode?: string;
	/** The worker's own claim that its task is done: what it printed, never inferred from idleness or exit. */
	completion: { summary: string; at: number } | null;
	blocked: WorkerBlock | null;
	/** The marker line being read; its text runs on until a blank line or MAX_CAPTURE_CHARACTERS. */
	capture: { kind: "completion" | "blocked"; start: number } | null;
	terminal: SwarmTerminalText;
	/** Independent of the rolling read buffer so eviction never creates a line start. */
	unfinishedLine: string;
}

export interface TrackedSwarm {
	starting?: boolean;
	earlyExits?: Map<string, WorkerState>;
	summary?: string;
	leader?: Leader;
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
const watchers = new Set<(workspaceId: string, blocked: boolean) => void>();
let stopWatching: (() => void) | null = null;

export function plainText(raw: string) {
	return new SwarmTerminalText().push(raw);
}

function append(run: Run, text: string) {
	run.output += text;
	if (run.output.length > KEPT_CHARACTERS) {
		const excess = run.output.length - KEPT_CHARACTERS;
		run.output = run.output.slice(excess);
		run.dropped += excess;
	}
}

/** The code is private to this worker, so ordinary output can't match. */
const markerLine = (marker: string, code: string) =>
	new RegExp(`^[ \\t\u23FA\u25CF\u2022]*${marker}[ \\t]+${code}(?:[ \\t]+([^\\n]*))?\\n`, "m");

function readCapture(text: string) {
	const lines = text.split("\n").map((line) => line.trim());
	const blank = lines.findIndex((line, index) => index > 0 && index < lines.length - 1 && !line);
	const joined = lines
		.slice(0, blank < 0 ? undefined : blank)
		.filter(Boolean)
		.join(" ");
	return {
		text: joined.slice(0, MAX_CAPTURE_CHARACTERS),
		closed: blank >= 0 || joined.length >= MAX_CAPTURE_CHARACTERS,
	};
}

function refreshCapture(run: Run) {
	const { capture } = run;
	if (!capture) return;
	const { text, closed } = readCapture(run.output.slice(Math.max(capture.start - run.dropped, 0)));
	if (capture.kind === "completion" && run.completion) run.completion.summary = text;
	if (capture.kind === "blocked") run.blocked = { need: text };
	if (closed) run.capture = null;
}

/** Finds the worker's explicit completion or blocked line. */
function noteCompletion(run: Run, text: string) {
	if (!run.completionCode || (run.completion && !run.capture) || !text) return;
	const end = text.lastIndexOf("\n") + 1;
	let newlyBlocked = false;
	if (end && !run.completion) {
		const region = run.unfinishedLine + text.slice(0, end);
		const regionStart = run.dropped + run.output.length - (text.length - end) - region.length;
		const done = markerLine(COMPLETION_MARKER, run.completionCode).exec(region);
		const block = done ? null : markerLine(BLOCKED_MARKER, run.completionCode).exec(region);
		const match = done ?? block;
		if (match) {
			const start = regionStart + match.index + match[0].length - 1 - (match[1]?.length ?? 0);
			newlyBlocked = !done;
			run.blocked = newlyBlocked ? { need: "" } : null;
			if (done) run.completion = { summary: "", at: Date.now() };
			run.capture = { kind: done ? "completion" : "blocked", start };
			invalidateSummary(run);
		}
	}
	refreshCapture(run);
	// Keep the start, never the tail, of an excessively long unfinished row.
	run.unfinishedLine = ((end ? "" : run.unfinishedLine) + text.slice(end)).slice(0, 4096);
	notifyChange(run.workspaceId, newlyBlocked);
}

function notifyChange(workspaceId: string, blocked = false) {
	for (const watcher of [...watchers]) watcher(workspaceId, blocked);
}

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
	if (["stopped", "finished", "failed", "released"].includes(run.state)) return;
	run.state = state;
	invalidateSummary(run);
	notifyChange(run.workspaceId);
}

/** Listens to the sessions the swarm server started, from the moment the server starts. */
export function watchRuns() {
	if (stopWatching) return;
	const lazify = globalThis.lazify;
	const stops = [
		lazify.onPtyData((event) => {
			const run = runs.get(event.runId);
			if (!run) return;
			run.lastActivity = Date.now();
			const text = run.terminal.push(event.data);
			append(run, text);
			noteCompletion(run, text);
			if (run.state === "waiting") run.state = "running";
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
			run.output = "";
			run.dropped = 0;
			run.lastActivity = Date.now();
			runs.delete(fromRunId);
			run.runId = toRunId;
			run.terminal = new SwarmTerminalText();
			run.unfinishedLine = "";
			runs.set(toRunId, run);
			const swarm = swarms.get(run.workspaceId);
			if (swarm) swarm.runIds = swarm.runIds.map((id) => (id === fromRunId ? toRunId : id));
			notifyChange(run.workspaceId);
		}),
	];
	stopWatching = () => {
		for (const stop of stops) stop();
	};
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
		terminal: new SwarmTerminalText(),
		unfinishedLine: "",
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

export function currentStep(run: Run) {
	const line = run.output
		.split("\n")
		.map((candidate) => candidate.trim())
		.filter(Boolean)
		.at(-1);
	return line ? line.slice(0, STEP_CHARACTERS) : null;
}

const completionOf = (run: Run) => (run.completion ? "reported" : run.completionCode ? "pending" : "not_requested");

/** Nothing more will happen: the worker said it is done, or its session ended. */
const settledRun = (run: Run) =>
	!run.stopping && !(run.blocked && LIVE.includes(run.state)) && (run.completion !== null || !LIVE.includes(run.state));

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
export function waitForChange(workspaceId: string, timeoutMs: number) {
	type Reason = "settled" | "blocked" | "timeout";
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
		const watcher = (changed: string, blocked: boolean) => {
			if (changed !== workspaceId) return;
			if (isSettled()) finish("settled");
			else if (blocked) finish("blocked");
		};
		const timer = setTimeout(() => finish("timeout"), timeoutMs);
		watchers.add(watcher);
	});
}

/** Output from `since` (a cursor from an earlier read), or the latest page when omitted. Read-only. */
export function readRun(run: Run, since?: number) {
	const end = run.dropped + run.output.length;
	const from = since === undefined ? Math.max(run.dropped, end - READ_PAGE_CHARACTERS) : Math.max(since, run.dropped);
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
