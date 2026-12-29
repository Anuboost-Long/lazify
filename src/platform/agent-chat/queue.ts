import { sendWorkerInput } from "@/features/agents/lib/swarm/swarm-input";
import { hasUnsentText } from "@/platform/unsent-text";
import type { ChatItem, Delivery, QueuedMessage, SendHold } from "@/shared/lib/agents/chat/contract";
import { claudeFolderTrust } from "@/shared/lib/agents/folder-trust";

import { beat, onBeat } from "./pulse";
import { endedRuns, freshRuns, liveRuns, onRunExit, onRunKeyed, runFor, turnOf, type LiveRun } from "./runs";
import { openScreen, type ScreenReading } from "./screen";
import { readStoredQueue, writeStoredQueue } from "./store";
import { transcriptOf } from "./transcripts";

interface SentMessage extends QueuedMessage {
	sentAt: number;
	known: Set<string>;
	transcriptId?: string;
}

export interface Queue {
	items: QueuedMessage[];
	paused: boolean;
	sending?: SentMessage;
	unconfirmed?: SentMessage;
	accepted: Set<string>;
	draftSeenAt: number;
	dispatching: boolean;
	cancelled: boolean;
	runId?: string;
	/** The marker of the last failed or stopped turn the queue has already paused for. */
	seenBreak?: string;
	/** The user sent or resumed after the last break, so it is no reason to pause again. */
	pastBreak?: boolean;
	/** Stop was pressed in Chat, so the marker it leaves needs no second pause. */
	stopping?: boolean;
}

const DELIVERY_TIMEOUT_MS = 20_000;
const DRAFT_SETTLE_MS = 2_000;
const IDENTITY_CHECK_MS = 50;
const OPEN_MENTION = /(?:^|\s)@\S+$/;

const queues = new Map<string, Queue>();
const loading = new Map<string, Promise<Queue>>();
let stopBeating: (() => void) | null = null;

const emptyQueue = (items: QueuedMessage[]): Queue => ({
	items,
	paused: items.length > 0,
	accepted: new Set(),
	draftSeenAt: 0,
	dispatching: false,
	cancelled: false,
});

export function queueOf(id: string): Promise<Queue> {
	const queue = queues.get(id);
	if (queue) return Promise.resolve(queue);

	let pending = loading.get(id);
	if (!pending) {
		pending = readStoredQueue(id)
			.then((items) => {
				const loaded = queues.get(id) ?? emptyQueue(items);
				queues.set(id, loaded);
				return loaded;
			})
			.finally(() => loading.delete(id));
		loading.set(id, pending);
	}
	return pending;
}

/** The queue in memory is what gets sent, so a failed save must not look like a failed send. */
const persist = (id: string, queue: Queue) => writeStoredQueue(id, queue.items).catch(() => undefined);

function stopWaiting(queue: Queue) {
	if (queue.sending && !queue.sending.transcriptId) queue.unconfirmed = queue.sending;
	queue.sending = undefined;
}

function keepBeating() {
	const busy = [...queues.values()].some((queue) => queue.sending || (queue.items.length && !queue.paused));
	if (busy) stopBeating ??= onBeat(pumpAll);
	else {
		stopBeating?.();
		stopBeating = null;
	}
}

const pumpAll = (runs: LiveRun[]) => Promise.all(Array.from(queues.keys(), (id) => pump(id, runs)));

onRunKeyed(async (from, to) => {
	const source = queues.get(from);
	if (!source) return;

	const target = queues.get(to);
	if (target) {
		target.items.push(...source.items.filter(({ id }) => !target.items.some((item) => item.id === id)));
		target.sending ??= source.sending;
		target.runId = source.runId;
	} else queues.set(to, source);
	queues.delete(from);
});

onRunExit((runId) => {
	for (const queue of queues.values()) {
		if (queue.runId !== runId) continue;
		queue.paused ||= queue.items.length > 0;
		stopWaiting(queue);
	}
	keepBeating();
});

export const normalised = (text: string) => text.replace(/\s+/g, " ").trim();

function submittable(text: string) {
	const payload = text
		.replace(/\r\n?/g, "\n")
		.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "")
		.trimEnd();
	// Return inserts a suggestion or a newline after these instead of submitting.
	return payload.endsWith("\\") || OPEN_MENTION.test(payload) ? `${payload} ` : payload;
}

/** True when a message can only go to the conversation the run's row shows. */
export const canAddress = (run: LiveRun) => run.certain || (freshRuns.has(run.runId) && !run.candidates);

export async function holdFor(run: LiveRun, screen: ScreenReading): Promise<SendHold | null> {
	const fresh = freshRuns.has(run.runId);
	if (turnOf(run) === "waiting" || screen.menu || screen.composer === "missing") return "terminal-prompt";
	if (fresh && screen.signInOrTrust) return "terminal-prompt";
	if (fresh && run.agentId === "claude" && (await claudeFolderTrust(run.accountId, run.projectPath)) === "untrusted")
		return "terminal-prompt";
	if (hasUnsentText(run.runId) || screen.composer === "draft") return "terminal-draft";
	return canAddress(run) ? null : "session-unknown";
}

async function readTranscript(run: LiveRun) {
	const transcript = run.key ? await transcriptOf(run.key, run.projectPath) : null;
	await transcript?.refresh();
	return transcript?.reader;
}

type UserMessage = Extract<ChatItem, { kind: "message" }>;
const isUserMessage = (item: ChatItem): item is UserMessage => item.kind === "message" && item.role === "user";

function records(item: UserMessage, text: string) {
	const recorded = normalised(item.text);
	const sent = normalised(submittable(text));
	return item.truncated ? sent.startsWith(recorded) : recorded === sent;
}

/** Ties what was sent to its transcript record, so it is shown once. */
export function matchSent(queue: Queue, items: readonly ChatItem[]) {
	for (const sent of [queue.sending, queue.unconfirmed]) {
		if (!sent || sent.transcriptId) continue;
		sent.transcriptId = items.find(
			(item) => isUserMessage(item) && !sent.known.has(item.id) && records(item, sent.text),
		)?.id;
		if (sent.transcriptId) queue.accepted.add(sent.transcriptId);
	}
	if (queue.unconfirmed?.transcriptId) queue.unconfirmed = undefined;
}

/** The marker the newest turn broke off with; anything the agent did after it means it recovered. */
function breakOf(items: readonly ChatItem[]) {
	const last = items.filter((item) => !item.parentId).at(-1);
	return last?.kind === "marker" && (last.marker === "error" || last.marker === "interrupted") ? last : undefined;
}

function pauseAfterBreak(queue: Queue, items: readonly ChatItem[]) {
	const broken = breakOf(items);
	const known = queue.pastBreak;
	queue.pastBreak = false;
	if (!broken || broken.id === queue.seenBreak) return;

	queue.seenBreak = broken.id;
	if (broken.marker === "interrupted" && queue.stopping) queue.stopping = false;
	else if (!known) queue.paused ||= queue.items.length > 0;
}

async function confirm(queue: Queue, run: LiveRun) {
	if (!queue.sending && !queue.unconfirmed && !queue.items.length) return;

	const reader = await readTranscript(run);
	matchSent(queue, reader?.items ?? []);
	pauseAfterBreak(queue, reader?.items ?? []);

	const sent = queue.sending;
	if (!sent) return;
	if (sent.transcriptId) {
		if (reader?.lastTurnEnded && turnOf(run) === "idle") queue.sending = undefined;
	} else if (Date.now() - sent.sentAt >= DELIVERY_TIMEOUT_MS) {
		stopWaiting(queue);
		queue.paused = true;
	}
}

async function dispatch(id: string, queue: Queue, run: LiveRun): Promise<Delivery> {
	const known = new Set((await readTranscript(run))?.items.map((item) => item.id));
	const screen = await openScreen(run.runId);
	try {
		const hold = await holdFor(run, screen.read());
		if (hold === "terminal-draft") queue.draftSeenAt = Date.now();
		if (hold || turnOf(run) !== "idle" || Date.now() - queue.draftSeenAt < DRAFT_SETTLE_MS) return "queued";

		const item = queue.items[0];
		// Nothing may be awaited between this check and the paste.
		const blocked = queue.paused || queue.cancelled || hasUnsentText(run.runId);
		if (!item || blocked) return "queued";

		queue.items.shift();
		const sent = { ...item, sentAt: Date.now(), known };
		queue.sending = sent;
		queue.stopping = false;

		let moved = false;
		let latest = run;
		let delivering = true;
		const watchIdentity = async (): Promise<void> => {
			await new Promise((resolve) => setTimeout(resolve, IDENTITY_CHECK_MS));
			if (!delivering) return;

			const now = (await liveRuns()).find((candidate) => candidate.runId === run.runId);
			if (now?.id !== run.id || !canAddress(now)) moved = true;
			else latest = now;
			await watchIdentity();
		};
		const payload = submittable(item.text);
		const delivery = sendWorkerInput(run.runId, payload, false, () => {
			if (moved || queue.cancelled || endedRuns.has(run.runId)) return false;

			// Our own echo can read as a prompt, so it is told apart from a real one.
			const { echoed, menu } = screen.read(payload);
			return !menu && (echoed || turnOf(latest) !== "waiting");
		});
		void watchIdentity().catch(() => {
			moved = true;
		});
		const written = await delivery.finally(() => {
			delivering = false;
		});

		if (queue.unconfirmed === sent) queue.unconfirmed = undefined;
		queue.sending = written ? sent : undefined;
		if (!written) {
			queue.items.unshift(item);
			queue.paused = true;
		} else freshRuns.delete(run.runId);
		await persist(id, queue);
		return written ? "sending" : "rejected";
	} finally {
		screen.dispose();
	}
}

export async function pump(id: string, runs: LiveRun[]): Promise<Delivery> {
	const queue = await queueOf(id);
	if (queue.dispatching) return "queued";
	queue.dispatching = true;

	try {
		const run = runFor(runs, id);
		if (run?.id !== id) {
			queue.paused ||= queue.items.length > 0;
			stopWaiting(queue);
			return "queued";
		}
		queue.runId = run.runId;
		await confirm(queue, run);
		if (!queue.items.length || queue.paused || queue.sending || run.swarm) return "queued";

		const turn = turnOf(run);
		if (turn === "waiting") queue.paused = !freshRuns.has(run.runId);
		if (turn !== "idle") return "queued";

		queue.cancelled = false;
		return await dispatch(id, queue, run);
	} finally {
		queue.dispatching = false;
		keepBeating();
	}
}

export async function enqueue(id: string, text: string, runs: LiveRun[]): Promise<Delivery> {
	const queue = await queueOf(id);
	const item = { id: crypto.randomUUID(), text };
	if (!queue.items.length) {
		queue.paused = false;
		queue.pastBreak = true;
	}
	queue.items.push(item);
	queue.unconfirmed = undefined;
	await persist(id, queue);

	const delivery = await pump(id, runs);
	keepBeating();
	void beat();
	if (queue.sending?.id === item.id) return "sending";
	return delivery === "rejected" ? delivery : "queued";
}

async function change(id: string, apply: (queue: Queue) => void) {
	const queue = await queueOf(id);
	apply(queue);
	await persist(id, queue);
	keepBeating();
	void beat();
}

export const editQueued = (id: string, messageId: string, text: string) =>
	change(id, (queue) => {
		queue.items = queue.items.map((item) => (item.id === messageId ? { ...item, text } : item));
	});

export const removeQueued = (id: string, messageId: string) =>
	change(id, (queue) => {
		queue.items = queue.items.filter((item) => item.id !== messageId);
	});

export const resumeQueue = (id: string) =>
	change(id, (queue) => {
		queue.paused = false;
		queue.pastBreak = true;
		queue.cancelled = false;
		stopWaiting(queue);
	});

export const pauseQueue = (id: string) =>
	change(id, (queue) => {
		queue.paused = true;
		queue.cancelled = true;
		queue.stopping = true;
		stopWaiting(queue);
	});
