import { expect, it, vi } from "vitest";

vi.mock("@chain/sdk", () => ({ desktop: {} }));

import { DEFAULT_VOICE_ID, voiceInstallFailure, VOICES } from "@/platform/tts";

it("tells a cancelled download, a changed file and a failed download apart", () => {
	expect(voiceInstallFailure({ code: "CANCELLED" })).toBeNull();
	expect(voiceInstallFailure({ code: "INTEGRITY_FAILED" })).toBe("changed");
	expect(voiceInstallFailure({ code: "UNAVAILABLE" })).toBe("download");
	expect(voiceInstallFailure(new Error("offline"))).toBe("download");
});

it("gives every voice an id the model store accepts", () => {
	expect(VOICES.map((voice) => voice.id)).toContain(DEFAULT_VOICE_ID);
	for (const voice of VOICES) expect(voice.id).toMatch(/^[a-z0-9-]{1,64}$/);
});
