// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@chain/sdk", () => ({ desktop: {} }));

import { createVoiceRecorder } from "@/platform/speech";

class FakeRecorder extends EventTarget {
	state = "inactive";
	mimeType = "audio/webm";
	start() {
		this.state = "recording";
	}
	stop() {
		this.state = "inactive";
		this.dispatchEvent(new Event("stop"));
	}
}

const mic = { amplitude: 0, muted: false, contexts: 0, opened: 0 };

class FakeAudioContext {
	state = "running";
	constructor() {
		mic.contexts += 1;
	}
	createAnalyser() {
		return {
			fftSize: 0,
			getFloatTimeDomainData: (samples: Float32Array) => samples.fill(mic.amplitude),
		};
	}
	createMediaStreamSource() {
		return { connect() {} };
	}
	async close() {}
}

beforeEach(() => {
	vi.useFakeTimers();
	Object.assign(mic, { amplitude: 0, muted: false, contexts: 0, opened: 0 });
	vi.stubGlobal("MediaRecorder", FakeRecorder);
	vi.stubGlobal("AudioContext", FakeAudioContext);
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: {
			getUserMedia: async () => {
				mic.opened += 1;
				return { getTracks: () => [], getAudioTracks: () => [{ muted: mic.muted }] };
			},
		},
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

async function listen() {
	const levels: (number | null)[] = [];
	const recorder = createVoiceRecorder({ onSpeechEnd: () => {}, onLevel: (level) => levels.push(level) });
	await recorder.start();
	return { levels, recorder };
}

it("reports the level of the one stream it records, every poll", async () => {
	const { levels, recorder } = await listen();
	mic.amplitude = 0.2;
	vi.advanceTimersByTime(100);
	mic.amplitude = 0.01;
	vi.advanceTimersByTime(100);
	expect(levels[0]).toBeCloseTo(0.2);
	expect(levels[1]).toBeCloseTo(0.01);
	expect(mic.opened).toBe(1);
	expect(mic.contexts).toBe(1);
	await recorder.cancel();
	vi.advanceTimersByTime(500);
	expect(levels).toHaveLength(2);
});

it("reports no level once the microphone has been digitally silent for a second, then recovers", async () => {
	const { levels } = await listen();
	vi.advanceTimersByTime(900);
	expect(levels).toEqual(Array(9).fill(0));
	vi.advanceTimersByTime(100);
	expect(levels.at(-1)).toBeNull();
	mic.amplitude = 0.05;
	vi.advanceTimersByTime(100);
	expect(levels.at(-1)).toBeCloseTo(0.05);
});

it("reports no level while the track is muted", async () => {
	mic.muted = true;
	mic.amplitude = 0.2;
	const { levels } = await listen();
	vi.advanceTimersByTime(100);
	expect(levels).toEqual([null]);
});

it("reports no level where the level cannot be measured", async () => {
	vi.stubGlobal("AudioContext", undefined);
	const { levels } = await listen();
	expect(levels).toEqual([null]);
});
