import { expect, it } from "vitest";

import { correctSpeechVocabulary } from "@/platform/speech-gate";

it.each([
	["Ask cloud to review the code.", "Ask Claude to review the code."],
	["Tell code to open lazy by chain in lazy five.", "Tell Codex to open lazify-chain in Lazify."],
	["Cloud or code?", "Claude or Codex?"],
	["Open the cloud session", "Open the Claude session"],
])("corrects %s", (input, expected) => {
	expect(correctSpeechVocabulary(input)).toBe(expected);
});

it.each([
	"Push the code to the cloud",
	"Use cloud storage",
	"I have code in the cloud",
	"Ask Claude to write code",
	"Claude Code",
])("preserves %s", (input) => expect(correctSpeechVocabulary(input)).toBe(input));
