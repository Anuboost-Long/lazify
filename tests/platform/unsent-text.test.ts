import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { hasUnsentText, trackUnsentText } from "@/platform/unsent-text";

const type = (...inputs: string[]) => inputs.forEach((data) => trackUnsentText("r", data));

beforeEach(() => {
	vi.useFakeTimers();
	type("\x03");
});
afterEach(() => vi.useRealTimers());

it.each([
	["typed text", ["h", "i"]],
	["a multi-line paste", ["\x1b[200~one\rtwo\x1b[201~"]],
	["a backslash newline", ["h", "i", "\\", "\r"]],
	["an Option+Return newline", ["h", "i", "\x1b\r"]],
	["a message starting with digits", ["1", "2", " ", "f"]],
	["an accepted @file suggestion", ["@src/fo", "\r"]],
	["some words left after deleting one", ["a", "b", " ", "c", "\x17"]],
])("sees a draft in %s", (_case, inputs) => {
	type(...inputs);
	expect(hasUnsentText("r")).toBe(true);
	vi.advanceTimersByTime(600_000);
	expect(hasUnsentText("r")).toBe(true);
});

it.each([
	["Return", ["h", "i", "\r"]],
	["Return after a paste", ["\x1b[200~one\rtwo\x1b[201~", "\r"]],
	["backspacing it all", ["h", "i", "\x7f", "\x7f", "\x7f"]],
	["deleting the word", ["h", "i", "\x1b\x7f"]],
	["Return after an accepted @file suggestion", ["@src/fo", "\r", "\r"]],
	["backspacing emoji", ["👍", "🎉", "👨‍👩‍👧", "🇰🇭", "\x7f", "\x7f", "\x7f", "\x7f"]],
	["backspacing Khmer typed a key at a time", ["ក", "ំ", "ព", "ុ", "ជ", "ា", "\x7f", "\x7f", "\x7f"]],
	["backspacing Khmer subscripts", ["ខ", "្", "ម", "ែ", "រ", "\x7f", "\x7f"]],
	["backspacing Khmer an input method sent whole", ["កំពុង", "\x7f", "\x7f", "\x7f"]],
	["Ctrl+C", ["h", "i", "\x03"]],
	["Ctrl+U", ["h", "i", "\x15"]],
])("sees no draft after %s", (_case, inputs) => {
	type(...inputs);
	expect(hasUnsentText("r")).toBe(false);
});

it("ignores the terminal's own replies and focus reports", () => {
	type("\x1b]11;rgb:1111/1111/1111\x1b\\", "\x1b[I", "\x1b[?1;2c", "\x1b[A");
	expect(hasUnsentText("r")).toBe(false);
});

it.each([[["1"]], [["y"]], [["1", "1"]]])("lets go of the menu answer %j after a moment", (keys) => {
	type(...keys);
	expect(hasUnsentText("r")).toBe(true);
	vi.advanceTimersByTime(3_000);
	expect(hasUnsentText("r")).toBe(false);
});
