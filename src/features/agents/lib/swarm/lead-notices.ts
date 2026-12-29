import { hasUnsentText, onUnsentTextCleared } from "@/platform/unsent-text";

import { isCurrentLeader, subscribeLeadership, type Leader } from "./swarm-leaders";

// Keeps a notice out of the burst that submitted the user's own message.
const SETTLE_MS = 400;
const RETRY_MS = 5_000;

const queues = new Map<Leader, string[]>();

function draftGone(leader: Leader) {
	return new Promise<void>((resolve) => {
		const check = () => {
			if (hasUnsentText(leader.runId) && isCurrentLeader(leader)) return;
			stopText();
			stopLeadership();
			setTimeout(resolve, SETTLE_MS);
		};
		const stopText = onUnsentTextCleared(check);
		const stopLeadership = subscribeLeadership(check);
	});
}

/**
 * Sends in order, but never while the user has unsent text in the lead's terminal: the notice's Return would submit it.
 * A send that answers false, as when the lead is asking for permission, is tried again.
 */
export async function queueLeadNotice(
	leader: Leader,
	text: string,
	send: (text: string) => Promise<unknown> | undefined,
) {
	const waiting = queues.get(leader);
	if (waiting) {
		waiting.push(text);
		return;
	}
	const queue = [text];
	queues.set(leader, queue);
	while (queue.length && isCurrentLeader(leader)) {
		if (hasUnsentText(leader.runId)) await draftGone(leader);
		else if ((await send(queue[0])?.catch(() => undefined)) === false)
			await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
		else queue.shift();
	}
	queues.delete(leader);
}
