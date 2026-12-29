// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const tts = vi.hoisted(() => ({
	DEFAULT_VOICE_ID: "george",
	installedVoices: vi.fn(async () => ["george"]),
	isKnownVoice: () => true,
	voiceEffect: vi.fn((): unknown => undefined),
	installVoice: vi.fn(async () => undefined),
	loadVoice: vi.fn(async () => undefined),
	removeVoice: vi.fn(async () => undefined),
	cancelVoiceInstall: vi.fn(async () => undefined),
	voiceInstallFailure: () => "download" as const,
	synthesizeSpeech: vi.fn(async () => new Uint8Array([1])),
	streamSpeech: vi.fn(),
}));
vi.mock("@/platform/tts", () => tts);

const output = vi.hoisted(() => ({
	play: vi.fn(),
	finished: vi.fn(async () => undefined),
	close: vi.fn(),
	create: vi.fn(),
}));
vi.mock("@/features/agents/lib/assistant/say/voice-output", () => ({
	startDelay: () => 0.5,
	createVoiceOutput: (...args: unknown[]) => {
		output.create(...args);
		return output;
	},
}));

import { updateAssistantSettings } from "@/features/agents/lib/assistant/assistant-settings";
import {
	refreshVoices,
	speak,
	spokenReplies,
	stopSpeaking,
	turnOffSpokenReplies,
	turnOnSpokenReplies,
} from "@/features/agents/lib/assistant/say/spoken-replies";

const chunks = (...parts: number[][]) => ({
	sampleRate: 24000,
	cancel: vi.fn(async () => undefined),
	async *[Symbol.asyncIterator]() {
		for (const part of parts) yield Int16Array.from(part);
	},
});

beforeEach(async () => {
	vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
	await refreshVoices();
	await turnOnSpokenReplies();
});

afterEach(() => {
	stopSpeaking();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

it("plays each chunk as it arrives and stops when the last one ends", async () => {
	tts.streamSpeech.mockResolvedValue(chunks([1, 2], [3, 4]));
	await speak("Two chunks.");
	expect(output.play.mock.calls.map(([, delay]) => delay)).toEqual([0.5, 0]);
	expect(output.create).toHaveBeenCalledWith(24000, undefined, 1);
	expect(tts.synthesizeSpeech).not.toHaveBeenCalled();
	expect(spokenReplies().speaking).toBe(false);
});

it("falls back to the whole recording when streaming cannot start", async () => {
	tts.streamSpeech.mockRejectedValue(new Error("UNSUPPORTED"));
	await speak("Hello.").catch(() => undefined);
	expect(tts.synthesizeSpeech).toHaveBeenCalledTimes(1);
});

it("plays a voice through the effect its pack asked for", async () => {
	const effect = { ring: { delayMs: 2, mix: 0.3 } };
	tts.voiceEffect.mockReturnValueOnce(effect);
	tts.streamSpeech.mockResolvedValue(chunks([1]));
	await speak("Hello.");
	expect(output.create).toHaveBeenCalledWith(24000, effect, 1);
});

it("speaks a decimal number as one number", async () => {
	tts.streamSpeech.mockResolvedValue(chunks([1]));
	await speak("Sonnet 5.5 finished.");
	expect(tts.streamSpeech).toHaveBeenCalledWith("Sonnet 5 point 5 finished.", expect.anything(), 1);
});

it("speaks at the chosen speed and volume", async () => {
	tts.streamSpeech.mockResolvedValue(chunks([1]));
	updateAssistantSettings({ speed: 1.5, volume: 0.4 });
	try {
		await speak("Done.");
		expect(tts.streamSpeech).toHaveBeenCalledWith("Done.", expect.anything(), 1.5);
		expect(output.create).toHaveBeenCalledWith(24000, undefined, 0.4);
	} finally {
		updateAssistantSettings({ speed: 1, volume: 1 });
	}
});

it("releases a reply that was stopped before its audio began", async () => {
	let begin: (speech: ReturnType<typeof chunks>) => void = () => undefined;
	tts.streamSpeech.mockReturnValueOnce(new Promise((resolve) => (begin = resolve)));
	const speaking = speak("Too late.");
	stopSpeaking();
	const speech = chunks([1]);
	begin(speech);
	await speaking;
	expect(speech.cancel).toHaveBeenCalledTimes(1);
	expect(output.create).not.toHaveBeenCalled();
	expect(tts.synthesizeSpeech).not.toHaveBeenCalled();
});

it("can still stop the newer reply when an older one begins late", async () => {
	let beginOld: (speech: ReturnType<typeof chunks>) => void = () => undefined;
	tts.streamSpeech.mockReturnValueOnce(new Promise((resolve) => (beginOld = resolve)));
	const older = speak("Old.");

	const newer = {
		...chunks(),
		async *[Symbol.asyncIterator]() {
			yield Int16Array.from([1]);
			await new Promise(() => undefined);
		},
	};
	tts.streamSpeech.mockResolvedValueOnce(newer);
	void speak("New.");
	await vi.waitFor(() => expect(output.play).toHaveBeenCalledTimes(1));
	beginOld(chunks([1]));
	await older;

	stopSpeaking();
	expect(newer.cancel).toHaveBeenCalledTimes(1);
});

it("turns spoken replies off even when the choice can't be saved", () => {
	vi.stubGlobal("localStorage", {
		getItem: () => null,
		setItem: () => {
			throw new Error("QuotaExceededError");
		},
	});
	turnOffSpokenReplies();
	expect(spokenReplies().enabled).toBe(false);
});
