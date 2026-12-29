import { atom, useAtom } from "jotai";

const MINUTE_MS = 60 * 1000;
const DEFAULT_MS = 25 * MINUTE_MS;
export const MIN_FOCUS_MINUTES = 1;
export const MAX_FOCUS_MINUTES = 23 * 60 + 59;
const STORAGE_KEY = "lazify-desktop-focus-timer";

interface FocusTimer {
	/** When a running timer runs out, or null while paused or reset. */
	endsAt: number | null;
	/** Time left while paused. */
	remainingMs: number;
	/** The length the user chose; reset returns to it. */
	durationMs: number;
}

const fresh = (durationMs: number): FocusTimer => ({ endsAt: null, remainingMs: durationMs, durationMs });

const isLength = (ms: unknown): ms is number =>
	typeof ms === "number" && ms >= MIN_FOCUS_MINUTES * MINUTE_MS && ms <= MAX_FOCUS_MINUTES * MINUTE_MS;

/** Kept by end time rather than by ticking, so it keeps counting while home is closed. */
function readStored(): FocusTimer {
	try {
		const parsed = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<FocusTimer> | null;
		// Missing when saved before the length could be chosen.
		const durationMs = parsed?.durationMs ?? DEFAULT_MS;
		if (!isLength(durationMs)) return fresh(DEFAULT_MS);
		const remainingMs = parsed?.remainingMs;
		if (typeof remainingMs !== "number" || remainingMs < 0 || remainingMs > durationMs) return fresh(durationMs);
		return { endsAt: Number.isFinite(parsed?.endsAt) ? (parsed?.endsAt as number) : null, remainingMs, durationMs };
	} catch {
		return fresh(DEFAULT_MS);
	}
}

const focusTimerAtom = atom<FocusTimer>(readStored());

export function useFocusTimer(now: Date) {
	const [timer, setTimerAtom] = useAtom(focusTimerAtom);

	const setTimer = (next: FocusTimer) => {
		setTimerAtom(next);
		try {
			globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
		} catch {
			// The timer still runs for this session.
		}
	};

	const running = timer.endsAt !== null;
	// Never more than it started with: `now` is up to a second old, and the computer's clock can be set back.
	const remainingAt = (time: number) =>
		timer.endsAt === null ? timer.remainingMs : Math.min(timer.remainingMs, Math.max(0, timer.endsAt - time));
	const remainingMs = remainingAt(now.getTime());

	const { durationMs } = timer;

	return {
		running,
		remainingMs,
		done: remainingMs === 0,
		/** Not started, or reset: the length can still be changed. */
		idle: !running && remainingMs === durationMs,
		minutes: Math.round(durationMs / MINUTE_MS),
		start: () => setTimer({ ...timer, endsAt: Date.now() + timer.remainingMs }),
		pause: () => setTimer({ ...timer, endsAt: null, remainingMs: remainingAt(Date.now()) }),
		reset: () => setTimer(fresh(durationMs)),
		setMinutes: (minutes: number) =>
			setTimer(fresh(Math.min(MAX_FOCUS_MINUTES, Math.max(MIN_FOCUS_MINUTES, Math.round(minutes))) * MINUTE_MS)),
	};
}

export function formatCountdown(ms: number) {
	const seconds = Math.ceil(ms / 1000);
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor(seconds / 60) % 60;
	const rest = String(seconds % 60).padStart(2, "0");
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}
