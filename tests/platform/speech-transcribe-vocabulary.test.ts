// @vitest-environment jsdom

import { beforeEach, expect, it, vi } from "vitest";

const transcribe = vi.hoisted(() => vi.fn(async () => ({ text: "hello", locale: "en-US" })));

vi.mock("@chain/sdk", () => ({
	desktop: {
		speech: { transcribe },
		folders: {
			appFolder: async () => ({ path: "/tmp" }),
			writeBytes: async () => undefined,
			delete: async () => undefined,
		},
	},
}));

import { createVoiceRecorder } from "@/platform/speech";

class FakeRecorder extends EventTarget {
	state = "inactive";
	mimeType = "audio/webm";
	start() {
		this.state = "recording";
	}
	stop() {
		this.state = "inactive";
		this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob(["x"]) }));
		this.dispatchEvent(new Event("stop"));
	}
}

beforeEach(() => {
	transcribe.mockClear();
	vi.stubGlobal("MediaRecorder", FakeRecorder);
	Blob.prototype.arrayBuffer = async () => new ArrayBuffer(4);
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: { getUserMedia: async () => ({ getTracks: () => [] }) },
	});
});

it("hands the vocabulary to the transcription", async () => {
	const recorder = createVoiceRecorder({ vocabulary: ["Claude", "Codex"] });
	await recorder.start();
	await recorder.stop();
	expect(transcribe).toHaveBeenCalledWith(
		expect.anything(),
		expect.objectContaining({ vocabulary: ["Claude", "Codex"] }),
	);
});
