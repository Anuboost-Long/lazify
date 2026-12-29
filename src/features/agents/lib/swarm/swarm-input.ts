import { heldSessionWatch } from "./swarm-held";

// PTY input works even when a worker's workspace has no mounted xterm.
// Match xterm's bracketed paste and Enter, keeping Enter out of the paste burst.
const STARTUP_GRACE_MS = 700;
const STARTUP_TIMEOUT_MS = 5000;
const SUBMIT_DELAY_MS = 200;
// The terminal keeps its last 512 KB, up to 3 bytes a character. A backlog this long has
// lost its start, where the agent turned bracketed paste on.
const TRIMMED_BACKLOG_LENGTH = 150_000;

// Keep each paste and its Return together, including across callers. The first
// item subscribes immediately so it cannot miss a synchronous terminal exit.
const tails = new Map<string, Promise<boolean>>();
// New sessions holding their first text until the user answers a question on screen.
const awaitingUser = new Set<string>();

export function sendWorkerInput(runId: string, text: string, initial: boolean, valid: () => boolean = () => true) {
	if (!initial && awaitingUser.has(runId)) return Promise.resolve(false);
	const previous = tails.get(runId);
	const start = () =>
		new Promise<boolean>((resolve) => {
			if (!valid()) return resolve(false);
			deliver(runId, text, initial, valid, resolve, !!previous);
		});
	const delivery = (previous ? previous.then((ok) => (ok ? start() : false)) : start()).catch(() => false);
	tails.set(runId, delivery);
	void delivery.then(() => {
		if (tails.get(runId) === delivery) tails.delete(runId);
	});
	return delivery;
}

function deliver(
	runId: string,
	text: string,
	initial: boolean,
	valid: () => boolean,
	resolve: (ok: boolean) => void,
	queued: boolean,
) {
	const api = globalThis.lazify;
	// Pasted text must not be able to end its own paste or inject terminal keys.
	const payload = text.replace(/\r\n?/g, "\n").replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "");
	if (!payload.trim()) return resolve(false);

	let phase: "waiting" | "pasted" | "done" = "waiting";
	let timer: ReturnType<typeof setTimeout> | undefined;
	let bracketed = false;
	let tail = "";
	let liveModeSeen = false;
	const session = heldSessionWatch();

	function cancel(ok = false) {
		phase = "done";
		awaitingUser.delete(runId);
		clearTimeout(timer);
		clearTimeout(deadline);
		stopData();
		stopStatus();
		stopKilled();
		resolve(ok);
	}

	function paste() {
		if (phase !== "waiting") return;
		const blocker = valid() ? session.blocker() : "dialog";
		if (blocker === "dialog" || (blocker && !initial)) return cancel();
		clearTimeout(deadline);
		clearTimeout(timer);
		if (blocker) {
			// Return would answer it. The next output, such as the user's answer, looks again.
			timer = undefined;
			awaitingUser.add(runId);
			return;
		}
		awaitingUser.delete(runId);
		phase = "pasted";
		api.ptyWrite(runId, bracketed ? `\x1b[200~${payload.replaceAll("\n", "\r")}\x1b[201~` : payload);
		timer = setTimeout(() => {
			if (phase !== "pasted") return;
			if (!valid() || session.blocker(payload)) return cancel();
			api.ptyWrite(runId, "\r");
			cancel(true);
		}, SUBMIT_DELAY_MS);
	}

	function observe(data: string, backlog = false) {
		if (phase !== "waiting") return;
		// A late backlog must not overwrite a newer live mode change.
		const chunk = backlog ? data : tail + data;
		const enabled = chunk.lastIndexOf("\x1b[?2004h");
		const disabled = chunk.lastIndexOf("\x1b[?2004l");
		if (enabled !== disabled && !(backlog && liveModeSeen)) {
			bracketed = enabled > disabled;
			if (!backlog) liveModeSeen = true;
		} else if (backlog && !liveModeSeen && data.length >= TRIMMED_BACKLOG_LENGTH) bracketed = true;
		if (!backlog || !tail) tail = chunk.slice(-7);
		if (!initial && backlog) {
			// Keep the next paste out of the preceding Return's event-loop turn.
			clearTimeout(timer);
			if (queued) timer = setTimeout(paste, 0);
			else paste();
		} else if (data && !timer) timer = setTimeout(paste, STARTUP_GRACE_MS);
	}

	const stopData = api.onPtyData((event) => {
		if (event.runId !== runId) return;
		session.output(event);
		observe(event.data);
	});
	const stopStatus = api.onScriptStatus((event) => {
		if (event.runId === runId && event.status !== "running") cancel();
	});
	const stopKilled = api.onSessionKilled((event) => {
		if (event.runId === runId) cancel();
	});
	const deadline = setTimeout(paste, STARTUP_TIMEOUT_MS);
	void api.ptyBacklog(runId).then(
		(backlog) => {
			session.backlog(backlog);
			observe(backlog.data, true);
		},
		() => observe("", true),
	);
}
