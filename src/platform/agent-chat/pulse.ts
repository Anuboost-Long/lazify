import { onAgentAttention, onAgentBusy, onAgentDone } from "@/platform/agents";
import { onScriptStatus, onSessionKilled } from "@/platform/scripts";
import { onUnsentTextCleared } from "@/platform/unsent-text";

import { liveRuns, type LiveRun } from "./runs";

const INTERVAL_MS = 1_000;

type Beat = (runs: LiveRun[]) => unknown;

const listeners = new Set<Beat>();
let stop: (() => void) | null = null;
let beating = false;
let again = false;

async function beatUntilSettled(): Promise<void> {
	again = false;
	const runs = await liveRuns();
	await Promise.allSettled(
		Array.from(listeners, async (listener) => {
			await listener(runs);
		}),
	);
	if (again) await beatUntilSettled();
}

export async function beat() {
	if (beating) {
		again = true;
		return;
	}
	beating = true;
	try {
		await beatUntilSettled();
	} catch {
		// The next beat reads everything again.
	} finally {
		beating = false;
	}
}

function start() {
	const nudge = () => void beat();
	const timer = setInterval(nudge, INTERVAL_MS);
	const subscriptions = [
		onAgentAttention(nudge),
		onAgentBusy(nudge),
		onAgentDone(nudge),
		onScriptStatus(nudge),
		onSessionKilled(nudge),
		onUnsentTextCleared(nudge),
	];

	return () => {
		clearInterval(timer);
		for (const unsubscribe of subscriptions) unsubscribe();
	};
}

/** Runs `listener` while something in chat is open or waiting to be sent. */
export function onBeat(listener: Beat) {
	listeners.add(listener);
	stop ??= start();

	return () => {
		listeners.delete(listener);
		if (listeners.size) return;
		stop?.();
		stop = null;
	};
}
