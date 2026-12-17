import { expect, it } from "vitest";

import { createSpeechGate } from "@/platform/speech-gate";

const run = (levels: number[], step = 100) => {
	const gate = createSpeechGate();
	for (const [index, level] of levels.entries()) {
		const result = gate(level, index * step);
		if (result) return { result, at: index * step };
	}
	return {};
};

const talk = (ms: number) => Array(ms / 100).fill(0.2);
const quiet = (ms: number) => Array(ms / 100).fill(0);

it("ends after speech followed by a pause", () => {
	expect(run([...talk(1000), ...quiet(2000)])).toEqual({ result: "heard", at: 2100 });
});

it("keeps listening through a short pause inside a sentence", () => {
	expect(run([...talk(600), ...quiet(800), ...talk(600), ...quiet(500)]).result).toBeUndefined();
});

it("ignores a blip shorter than the minimum speech", () => {
	expect(run([...talk(100), ...quiet(3000)]).result).toBeUndefined();
});

it("gives up when nobody speaks for the wait time", () => {
	expect(run(quiet(21_000))).toEqual({ result: "silent", at: 20_000 });
});
