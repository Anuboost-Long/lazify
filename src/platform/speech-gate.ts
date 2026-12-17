interface GateOptions {
	level?: number;
	silenceMs?: number;
	minSpeechMs?: number;
	waitMs?: number;
}

export type GateResult = "heard" | "silent" | undefined;

export function createSpeechGate({
	level = 0.03,
	silenceMs = 1200,
	minSpeechMs = 300,
	waitMs = 20_000,
}: GateOptions = {}) {
	let startedAt = -1;
	let firstSpeech = -1;
	let lastSpeech = -1;

	return function push(rms: number, now: number): GateResult {
		if (startedAt < 0) startedAt = now;
		if (rms >= level) {
			if (firstSpeech < 0) firstSpeech = now;
			lastSpeech = now;
			return undefined;
		}
		if (firstSpeech >= 0) {
			if (now - lastSpeech < silenceMs) return undefined;
			if (lastSpeech - firstSpeech >= minSpeechMs) return "heard";
			firstSpeech = -1;
			startedAt = now;
			return undefined;
		}
		return now - startedAt >= waitMs ? "silent" : undefined;
	};
}
