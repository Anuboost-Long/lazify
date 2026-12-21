// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const tts = vi.hoisted(() => ({
	DEFAULT_VOICE_ID: "voice",
	installedVoices: vi.fn(async () => ["voice"]),
	installVoice: vi.fn(async (_voiceId: string, _onProgress: (fraction: number) => void) => undefined),
	loadVoice: vi.fn(async (_voiceId: string) => undefined),
	removeVoice: vi.fn(async (_voiceId: string) => undefined),
	cancelVoiceInstall: vi.fn(async (_voiceId: string) => undefined),
	voiceInstallFailure: (error: unknown) => {
		const { message } = error as Error;
		if (message === "CANCELLED") return null;
		return message === "INTEGRITY_FAILED" ? ("changed" as const) : ("download" as const);
	},
	synthesizeSpeech: vi.fn(async (_text: string, _voiceId: string) => new Uint8Array([1])),
}));
vi.mock("@/platform/tts", () => tts);

import {
	addVoice,
	cancelVoiceSetup,
	chooseVoice,
	deleteVoice,
	downloadVoice,
	refreshVoices,
	speak,
	spokenReplies,
	stopSpeaking,
	turnOffSpokenReplies,
	turnOnSpokenReplies,
} from "@/features/agents/lib/assistant/say/spoken-replies";

class FakeAudio {
	static played: FakeAudio[] = [];
	onended: (() => void) | null = null;
	onerror: (() => void) | null = null;
	paused = false;
	constructor(readonly src: string) {}
	async play() {
		FakeAudio.played.push(this);
	}
	pause() {
		this.paused = true;
	}
}

beforeEach(() => {
	FakeAudio.played = [];
	vi.stubGlobal("Audio", FakeAudio);
	URL.createObjectURL = vi.fn(() => "blob:voice");
	URL.revokeObjectURL = vi.fn();
});

afterEach(async () => {
	turnOffSpokenReplies();
	chooseVoice("voice");
	vi.clearAllMocks();
	tts.installedVoices.mockResolvedValue([]);
	await deleteVoice("other");
	tts.installedVoices.mockResolvedValue(["voice"]);
});

it("stays silent until spoken replies are turned on", async () => {
	await speak("Done.");
	expect(tts.synthesizeSpeech).not.toHaveBeenCalled();
	expect(spokenReplies().speaking).toBe(false);
});

it("speaks a line with the installed voice and stops when it ends", async () => {
	await turnOnSpokenReplies();
	expect(spokenReplies().enabled).toBe(true);
	expect(tts.installVoice).not.toHaveBeenCalled();

	await speak("Two tasks started.");
	expect(tts.synthesizeSpeech).toHaveBeenCalledWith("Two tasks started.", "voice", 1);
	expect(FakeAudio.played).toHaveLength(1);
	expect(spokenReplies().speaking).toBe(true);

	FakeAudio.played[0].onended?.();
	expect(spokenReplies().speaking).toBe(false);
});

it("cuts the line off when the user interrupts", async () => {
	await turnOnSpokenReplies();
	await speak("A long answer.");
	stopSpeaking();
	expect(FakeAudio.played[0].paused).toBe(true);
	expect(spokenReplies().speaking).toBe(false);
});

it("lets a newer line replace one that is playing or still being synthesized", async () => {
	await turnOnSpokenReplies();
	await speak("First.");

	let finishSecond = (_wav: Uint8Array<ArrayBuffer>) => {};
	tts.synthesizeSpeech.mockImplementationOnce(() => new Promise((resolve) => (finishSecond = resolve)));
	const second = speak("Second.");
	expect(FakeAudio.played[0].paused).toBe(true);
	await vi.waitFor(() => expect(tts.synthesizeSpeech).toHaveBeenCalledTimes(2));

	await speak("Third.");
	finishSecond(new Uint8Array([2]));
	await second;

	expect(FakeAudio.played).toHaveLength(2);
	expect(spokenReplies().speaking).toBe(true);
});

it("stops reporting speech when the voice fails", async () => {
	await turnOnSpokenReplies();
	tts.synthesizeSpeech.mockRejectedValueOnce(new Error("UNSUPPORTED"));
	await speak("Done.");
	expect(FakeAudio.played).toHaveLength(0);
	expect(spokenReplies().speaking).toBe(false);
	expect(spokenReplies().setup).toEqual({ step: "failed", reason: "voice" });
});

it("asks before downloading the voice, then downloads and turns on", async () => {
	tts.installedVoices.mockResolvedValue([]);
	await turnOnSpokenReplies();
	expect(spokenReplies()).toMatchObject({ enabled: false, setup: { step: "confirm" } });
	expect(tts.installVoice).not.toHaveBeenCalled();

	cancelVoiceSetup();
	expect(spokenReplies().setup).toBeNull();

	tts.installVoice.mockImplementationOnce(async (_voiceId, onProgress) => {
		onProgress(0.42);
		expect(spokenReplies().setup).toEqual({ step: "downloading", percent: 42 });
	});
	await downloadVoice();
	expect(tts.loadVoice).toHaveBeenCalled();
	expect(spokenReplies()).toMatchObject({ enabled: true, setup: null });
});

it("says which step failed and stays off", async () => {
	tts.installedVoices.mockResolvedValue([]);
	tts.installVoice.mockRejectedValueOnce(new Error("UNAVAILABLE"));
	await downloadVoice();
	expect(spokenReplies()).toMatchObject({ enabled: false, setup: { step: "failed", reason: "download" } });

	tts.installedVoices.mockResolvedValue(["voice"]);
	tts.loadVoice.mockRejectedValueOnce(new Error("UNSUPPORTED"));
	await turnOnSpokenReplies();
	expect(spokenReplies()).toMatchObject({ enabled: false, setup: { step: "failed", reason: "voice" } });
});

it("says when the voice's file no longer matches, and says nothing when the download was cancelled", async () => {
	tts.installedVoices.mockResolvedValue([]);
	tts.installVoice.mockRejectedValueOnce(new Error("INTEGRITY_FAILED"));
	await downloadVoice();
	expect(spokenReplies()).toMatchObject({ enabled: false, setup: { step: "failed", reason: "changed" } });

	tts.installVoice.mockRejectedValueOnce(new Error("CANCELLED"));
	await downloadVoice();
	expect(spokenReplies()).toMatchObject({ enabled: false, setup: null });
});

it("downloads a voice by itself, shows its progress and starts using it when none was usable", async () => {
	tts.installedVoices.mockResolvedValue([]);
	await refreshVoices();
	tts.installVoice.mockImplementationOnce(async (_voiceId, onProgress) => {
		onProgress(0.5);
		expect(spokenReplies().voices.other).toEqual({ percent: 50 });
	});
	await addVoice("other");
	expect(tts.installVoice).toHaveBeenCalledWith("other", expect.any(Function));
	expect(spokenReplies()).toMatchObject({ enabled: false, voiceId: "other", voices: { other: "installed" } });
});

it("keeps the voice in use when another one is downloaded, and speaks with the one chosen", async () => {
	await turnOnSpokenReplies();
	await addVoice("other");
	expect(spokenReplies().voiceId).toBe("voice");

	chooseVoice("other");
	await speak("Done.");
	expect(tts.synthesizeSpeech).toHaveBeenCalledWith("Done.", "other", 1);
});

it("keeps a failed download's reason on that voice only", async () => {
	await refreshVoices();
	tts.installVoice.mockRejectedValueOnce(new Error("INTEGRITY_FAILED"));
	await addVoice("other");
	expect(spokenReplies().voices).toEqual({ voice: "installed", other: { failed: "changed" } });
	expect(spokenReplies().setup).toBeNull();
});

it("turns spoken replies off when the voice in use is removed", async () => {
	await turnOnSpokenReplies();
	tts.installedVoices.mockResolvedValue([]);
	await deleteVoice("voice");
	expect(tts.removeVoice).toHaveBeenCalledWith("voice");
	expect(spokenReplies()).toMatchObject({ enabled: false, voices: {} });
});
