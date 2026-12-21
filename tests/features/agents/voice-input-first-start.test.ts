// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { expect, it, vi } from "vitest";

import { useHandsFree } from "@/features/agents/components/assistant/use-hands-free";
import { useVoiceInput } from "@/features/agents/hooks/use-voice-input";

it("hears the first sentence when the bar opens already listening", async () => {
	const recorders: { stop: ReturnType<typeof vi.fn> }[] = [];
	const send = vi.fn(async () => "sent" as const);
	const { result } = renderHook(
		() => {
			const voice = useVoiceInput({
				recorder: () => {
					const recorder = {
						start: vi.fn(async () => undefined),
						stop: vi.fn(async () => ({ text: "Build it.", heardSpeech: true, locale: "en-US" })),
						cancel: vi.fn(async () => undefined),
					};
					recorders.push(recorder);
					return recorder;
				},
				send,
			});
			useHandsFree(voice, true, () => undefined);
			return voice;
		},
		{ wrapper: StrictMode },
	);

	await act(async () => result.current.release());

	expect(recorders.at(-1)?.stop).toHaveBeenCalledTimes(1);
	expect(send).toHaveBeenCalledWith("Build it.");
});
