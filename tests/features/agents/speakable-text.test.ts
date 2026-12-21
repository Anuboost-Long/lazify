import { expect, it } from "vitest";

import { speakableText } from "@/features/agents/lib/assistant/say/speakable-text";

it("reads a decimal as one number instead of two sentences", () => {
	expect(speakableText("Sonnet 5.5 is ready.")).toBe("Sonnet 5 point 5 is ready.");
	expect(speakableText("Version 1.2.3")).toBe("Version 1 point 2 point 3");
});

it("leaves full stops that end a sentence alone", () => {
	expect(speakableText("Done. 5 tests passed.")).toBe("Done. 5 tests passed.");
	expect(speakableText("Build 5.")).toBe("Build 5.");
});
