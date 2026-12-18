// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useVoiceInput } from "@/features/agents/hooks/use-voice-input";
import { createAssistantSpeechGate, joinSpeech } from "@/platform/speech-gate";

it("allows a longer pause and counts from the last speech", () => {
	const gate = createAssistantSpeechGate();
	gate(1, 0);
	gate(1, 400);
	expect(gate(0, 1600)).toBeUndefined();
	gate(1, 1800);
	expect(gate(0, 3399)).toBeUndefined();
	expect(gate(0, 3400)).toBe("heard");
});

it.each("and or but then between to the a with for of".split(" "))("holds %s", (word) => {
	expect(joinSpeech("", word + ".")).toEqual({ fragment: word, text: "" });
});

it("keeps fragments out of review until complete and clears them on discard", async () => {
	let text = "";
	const recorder = () => ({
		start: async () => {},
		stop: async () => ({ text, heardSpeech: true, locale: "en" }),
		cancel: async () => {},
	});
	const send = vi.fn(async () => "sent" as const);
	const { result } = renderHook(() => useVoiceInput({ recorder, send }));
	async function speak(input: string) {
		text = input;
		act(() => result.current.press());
		await act(async () => result.current.release());
	}
	await speak("Between?");
	expect(result.current.state.phase).toBe("idle");
	await speak("cloud and.");
	expect(result.current.state.phase).toBe("idle");
	await speak("code?");
	expect(result.current.state).toEqual({ phase: "review", text: "Between Claude and Codex?" });
	act(() => result.current.discard());
	await speak("Open the");
	act(() => result.current.discard());
	await speak("Stop");
	expect(result.current.state).toEqual({ phase: "review", text: "Stop" });
});
