// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useHandsFree } from "@/features/agents/components/assistant/use-hands-free";
import type { VoiceState } from "@/features/agents/hooks/use-voice-input";

afterEach(() => vi.useRealTimers());

const setup = (state: VoiceState, listening = true) => {
	const voice = { state, press: vi.fn(), release: vi.fn(), confirm: vi.fn(), discard: vi.fn() };
	const stop = vi.fn();
	const view = renderHook(
		(props: { state: VoiceState; listening: boolean }) =>
			useHandsFree({ ...voice, state: props.state }, props.listening, stop),
		{ initialProps: { state, listening } },
	);
	return { voice, stop, view };
};

it("opens the mic when idle and sends what it heard without a click", () => {
	const { voice, view } = setup({ phase: "idle" });
	expect(voice.press).toHaveBeenCalledTimes(1);
	view.rerender({ state: { phase: "review", text: "build it" }, listening: true });
	expect(voice.confirm).toHaveBeenCalledTimes(1);
});

it("returns to listening after a sent message", () => {
	vi.useFakeTimers();
	const { voice } = setup({ phase: "sent" });
	vi.advanceTimersByTime(1000);
	expect(voice.discard).toHaveBeenCalledTimes(1);
});

it("restarts silently when nothing was heard but stops on a real failure", () => {
	const quiet = setup({ phase: "failed", failure: { kind: "nothing-heard" } });
	expect(quiet.voice.discard).toHaveBeenCalled();
	expect(quiet.stop).not.toHaveBeenCalled();
	const refused = setup({ phase: "failed", failure: { kind: "microphone-refused" } });
	expect(refused.stop).toHaveBeenCalled();
	expect(refused.voice.discard).not.toHaveBeenCalled();
});

it("does nothing while the mic is off", () => {
	const { voice } = setup({ phase: "review", text: "x" }, false);
	expect(voice.press).not.toHaveBeenCalled();
	expect(voice.confirm).not.toHaveBeenCalled();
});
