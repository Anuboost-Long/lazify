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

export function createAssistantSpeechGate() {
	return createSpeechGate({ silenceMs: 1600 });
}

const DANGLING_END = /\b(and|or|but|then|between|to|the|a|with|for|of)[.,!?…:;]*$/i;

export function joinSpeech(fragment: string, continuation: string) {
	const text = [fragment, continuation.trim()].filter(Boolean).join(" ");
	return DANGLING_END.test(text) ? { fragment: text.replace(DANGLING_END, "$1"), text: "" } : { fragment: "", text };
}

const SPEECH_VOCABULARY = [
	[/\blazy by chain\b/gi, "lazify-chain"],
	[/\blazy five\b/gi, "Lazify"],
	[/(?<=\b(?:ask|tell|message|use agent) )cloud\b|\bcloud(?= (?:agent|session|code|codex)\b)/gi, "Claude"],
	[/(?<=\b(?:ask|tell|message|use agent) )code\b|\bcode(?= (?:agent|session)\b)/gi, "Codex"],
	[/\bcloud (and|or|vs|versus) (?:code|codex)\b/gi, "Claude $1 Codex"],
	[/\bclaude (and|or|vs|versus) code\b/gi, "Claude $1 Codex"],
] as const;

export const ASSISTANT_VOCABULARY = ["Claude", "Codex", "Lazify", "lazify-chain"];

export function correctSpeechVocabulary(text: string) {
	return SPEECH_VOCABULARY.reduce((value, [pattern, name]) => value.replace(pattern, name), text);
}
