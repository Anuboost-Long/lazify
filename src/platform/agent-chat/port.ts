import { ptyWrite } from "@/platform/scripts";
import { hasUnsentText } from "@/platform/unsent-text";
import type {
	ChatItem,
	ChatSnapshot,
	ConversationKey,
	ConversationPort,
	ConversationSummary,
	SendHold,
	SessionState,
} from "@/shared/lib/agents/chat/contract";

import { onBeat } from "./pulse";
import {
	canAddress,
	editQueued,
	enqueue,
	holdFor,
	matchSent,
	pauseQueue,
	queueOf,
	removeQueued,
	resumeQueue,
	type Queue,
} from "./queue";
import {
	failedConversations,
	freshRuns,
	liveRuns,
	READABLE_AGENTS,
	runFor,
	turnOf,
	type LiveRun,
	type Turn,
} from "./runs";
import { readScreen } from "./screen";
import { transcriptOf, type Transcript } from "./transcripts";

function capabilitiesOf(running: boolean, controllable: boolean, resumable: boolean) {
	return {
		send: controllable,
		streaming: false,
		respond: false,
		stop: controllable,
		models: false,
		effort: false,
		permissionModes: false,
		images: false,
		resume: resumable,
		openInMonitor: running,
	};
}

const unchanged = (before: ChatSnapshot, after: ChatSnapshot) => {
	const { items: oldItems, ...oldRest } = before;
	const { items, ...rest } = after;

	return (
		JSON.stringify(oldRest) === JSON.stringify(rest) &&
		oldItems.length === items.length &&
		items.every((item, index) => item === oldItems[index] || JSON.stringify(item) === JSON.stringify(oldItems[index]))
	);
};

export function openPort(conversation: ConversationSummary): ConversationPort {
	const listeners = new Set<() => void>();
	let boundId = conversation.id;
	let key: ConversationKey | null = conversation.key;
	let transcript: Transcript | null = null;
	let waitingSince = 0;
	let closed = false;
	let failure = failedConversations.get(conversation.id);
	let current: ChatSnapshot = {
		state: conversation.runId ? "idle" : "history-only",
		driver: "terminal",
		capabilities: capabilitiesOf(!!conversation.runId, false, false),
		items: [],
		hasEarlier: false,
		queue: [],
		queuePaused: false,
		hold: conversation.runId ? null : "not-running",
	};

	const publish = (next: ChatSnapshot, contentChanged = false) => {
		if (closed || (!contentChanged && unchanged(current, next))) return;
		current = next;
		for (const listener of listeners) listener();
	};

	function itemsOf(queue: Queue, run: LiveRun | undefined, turn: Turn): ChatItem[] {
		matchSent(queue, transcript?.reader.items ?? []);
		const items = (transcript?.reader.items ?? []).map((item) =>
			item.kind === "message" && queue.accepted.has(item.id) ? { ...item, delivery: "accepted" as const } : item,
		);
		const lastTurn = items.at(-1)?.turnId ?? "terminal";

		for (const [sent, delivery] of [
			[queue.unconfirmed, "unknown"],
			[queue.sending, "sending"],
		] as const) {
			if (sent && !sent.transcriptId)
				items.push({ id: sent.id, turnId: sent.id, kind: "message", role: "user", text: sent.text, delivery });
		}

		if (!run || turn !== "waiting") waitingSince = 0;
		else {
			waitingSince ||= Date.now();
			items.push({
				id: `terminal:${run.runId}`,
				turnId: lastTurn,
				kind: "request",
				request: { id: `terminal:${run.runId}`, raisedAt: waitingSince, kind: "terminal" },
			});
		}
		return items;
	}

	async function holdShown(run: LiveRun, queue: Queue, turn: Turn): Promise<SendHold | null> {
		if (turn === "waiting") return "terminal-prompt";
		if (queue.sending) return null;
		if (turn === "working") {
			if (hasUnsentText(run.runId)) return "terminal-draft";
			return canAddress(run) ? null : "session-unknown";
		}
		return holdFor(run, await readScreen(run.runId));
	}

	async function follow(run: LiveRun | undefined) {
		if (run?.previousId === boundId) boundId = run.id;
		const nextKey = run?.id === boundId ? run.key : key;
		if (nextKey?.sessionId !== key?.sessionId) transcript = null;
		key = nextKey;

		if (key && !transcript) transcript = await transcriptOf(key, run?.projectPath ?? conversation.projectPath);
		return transcript ? transcript.refresh() : false;
	}

	function stateOf(run: LiveRun | undefined, turn: Turn): SessionState {
		if (!run) return failure ? "failed" : "history-only";
		if (turn !== "idle") return turn;
		return freshRuns.has(run.runId) ? "starting" : "idle";
	}

	async function update(runs: LiveRun[]) {
		const run = runFor(runs, boundId);
		// Opening the conversation marks it seen, which clears the failure in the list.
		failure = run ? undefined : (failedConversations.get(boundId) ?? failure);
		const contentChanged = await follow(run);
		const queue = await queueOf(boundId);
		const turn = run ? turnOf(run) : "idle";
		const controllable = !!run && !run.swarm && READABLE_AGENTS.includes(run.agentId);

		let hold: SendHold | null = "not-running";
		if (run) hold = controllable ? await holdShown(run, queue, turn) : null;

		publish(
			{
				state: stateOf(run, turn),
				driver: "terminal",
				capabilities: capabilitiesOf(!!run, controllable, !run && !!key && !conversation.swarm),
				items: itemsOf(queue, run, turn),
				hasEarlier: transcript?.reader.hasEarlier ?? false,
				queue: queue.items.map((item) => ({ ...item })),
				queuePaused: queue.paused,
				hold,
				problem: failure,
			},
			contentChanged,
		);
	}

	let updating: Promise<void> = Promise.resolve();
	const scheduleUpdate = (runs: LiveRun[]) => {
		updating = updating.then(() => (closed ? undefined : update(runs))).catch(() => undefined);
		return updating;
	};
	const refresh = () => liveRuns().then(scheduleUpdate, () => undefined);

	const stopBeating = onBeat(scheduleUpdate);
	void refresh();

	const changeQueue = (apply: () => Promise<void>) => void apply().then(refresh);

	return {
		snapshot: () => current,
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		async loadEarlier() {
			if (!transcript) return;
			await transcript.reader.loadEarlier();
			const queue = await queueOf(boundId);
			const run = runFor(await liveRuns(), boundId);
			publish(
				{
					...current,
					items: itemsOf(queue, run, run ? turnOf(run) : "idle"),
					hasEarlier: transcript.reader.hasEarlier,
				},
				true,
			);
		},
		async send(text) {
			if (!text.trim()) return "rejected";

			const runs = await liveRuns();
			const run = runFor(runs, boundId);
			if (!run) throw new Error("This session isn't running.");
			if (run.swarm) throw new Error("Swarm sessions are driven from Monitor.");
			if (!READABLE_AGENTS.includes(run.agentId)) throw new Error("This agent only works in its terminal.");
			if (run.id !== boundId && run.previousId !== boundId)
				throw new Error("The terminal may hold another conversation.");
			if (!canAddress(run)) throw new Error("It isn't certain which conversation the terminal holds.");

			boundId = run.id;
			const delivery = await enqueue(boundId, text, runs);
			await refresh();
			return delivery;
		},
		editQueued: (id, text) => changeQueue(() => editQueued(boundId, id, text)),
		removeQueued: (id) => changeQueue(() => removeQueued(boundId, id)),
		resumeQueue: () => changeQueue(() => resumeQueue(boundId)),
		respond: () => Promise.reject(new Error("Answer this in the terminal.")),
		async stop() {
			const run = runFor(await liveRuns(), boundId);
			if (!run || run.swarm || (run.id !== boundId && run.previousId !== boundId)) return;

			boundId = run.id;

			await pauseQueue(boundId);
			const screen = await readScreen(run.runId);
			if (turnOf(run) === "working" && !screen.menu) ptyWrite(run.runId, "\x1b");
			await refresh();
		},
		close() {
			closed = true;
			stopBeating();
			listeners.clear();
		},
	};
}
