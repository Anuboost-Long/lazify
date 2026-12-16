// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useVoiceInput } from "@/features/agents/hooks/use-voice-input";
import type { VoiceRecorder, VoiceTranscript } from "@/platform/speech";

function deferred<T = void>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

const heard = (text: string): VoiceTranscript => ({ text, heardSpeech: true, locale: "en-US" });

function setup(sendResult: "sent" | "assistant-missing" = "sent") {
	const start = deferred();
	const stop = deferred<VoiceTranscript>();
	const recorder = {
		start: vi.fn(() => start.promise),
		stop: vi.fn(() => stop.promise),
		cancel: vi.fn(() => Promise.resolve()),
	} satisfies VoiceRecorder;
	const create = vi.fn(() => recorder);
	const send = vi.fn((_text: string) => Promise.resolve(sendResult));
	const view = renderHook(() => useVoiceInput({ recorder: create, send }));
	const flush = () => act(async () => {});
	return { ...view, recorder, create, send, start, stop, flush };
}

async function toReview(ctx: ReturnType<typeof setup>, text = "open the tests") {
	act(() => ctx.result.current.press());
	ctx.start.resolve();
	await ctx.flush();
	act(() => ctx.result.current.release());
	ctx.stop.resolve(heard(text));
	await ctx.flush();
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("voice input states", () => {
	it("starts idle and does not open the microphone", () => {
		const { result, create, recorder } = setup();
		expect(result.current.state).toEqual({ phase: "idle" });
		expect(create).not.toHaveBeenCalled();
		expect(recorder.start).not.toHaveBeenCalled();
	});

	it("records, transcribes and reaches review", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		ctx.start.resolve();
		await ctx.flush();
		expect(ctx.result.current.state.phase).toBe("recording");

		act(() => ctx.result.current.release());
		expect(ctx.result.current.state).toEqual({ phase: "transcribing" });

		ctx.stop.resolve(heard("run the build"));
		await ctx.flush();
		expect(ctx.result.current.state).toEqual({ phase: "review", text: "run the build" });
	});

	it("counts elapsed time while recording", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		ctx.start.resolve();
		await ctx.flush();
		await act(async () => {
			await vi.advanceTimersByTimeAsync(2000);
		});
		const { state } = ctx.result.current;
		expect(state.phase).toBe("recording");
		expect(state.phase === "recording" && state.elapsedMs).toBeGreaterThanOrEqual(1500);
	});
});

describe("voice input races", () => {
	it("ignores press while not idle", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		act(() => ctx.result.current.press());
		expect(ctx.create).toHaveBeenCalledTimes(1);
		expect(ctx.recorder.start).toHaveBeenCalledTimes(1);

		ctx.start.resolve();
		await ctx.flush();
		act(() => ctx.result.current.press());
		expect(ctx.recorder.start).toHaveBeenCalledTimes(1);

		act(() => ctx.result.current.release());
		act(() => ctx.result.current.press());
		expect(ctx.recorder.start).toHaveBeenCalledTimes(1);
		expect(ctx.result.current.state).toEqual({ phase: "transcribing" });

		ctx.stop.resolve(heard("hello"));
		await ctx.flush();
		act(() => ctx.result.current.press());
		expect(ctx.recorder.start).toHaveBeenCalledTimes(1);
		expect(ctx.result.current.state).toEqual({ phase: "review", text: "hello" });
	});

	it("stops after start resolves when released before the microphone opened", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		act(() => ctx.result.current.release());
		expect(ctx.recorder.stop).not.toHaveBeenCalled();

		ctx.start.resolve();
		await ctx.flush();
		expect(ctx.recorder.stop).toHaveBeenCalledTimes(1);
		expect(ctx.result.current.state).toEqual({ phase: "transcribing" });

		ctx.stop.resolve(heard("quick"));
		await ctx.flush();
		expect(ctx.result.current.state).toEqual({ phase: "review", text: "quick" });
	});

	it("never sticks in recording when start fails after an early release", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		act(() => ctx.result.current.release());
		ctx.start.reject(new Error("no device"));
		await ctx.flush();
		expect(ctx.result.current.state.phase).toBe("failed");
		expect(ctx.send).not.toHaveBeenCalled();
	});

	it("discard during transcribing cancels and drops the late transcript", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		ctx.start.resolve();
		await ctx.flush();
		act(() => ctx.result.current.release());
		expect(ctx.result.current.state).toEqual({ phase: "transcribing" });

		act(() => ctx.result.current.discard());
		expect(ctx.recorder.cancel).toHaveBeenCalled();
		expect(ctx.result.current.state).toEqual({ phase: "idle" });

		ctx.stop.resolve(heard("too late"));
		await ctx.flush();
		expect(ctx.result.current.state).toEqual({ phase: "idle" });
		expect(ctx.send).not.toHaveBeenCalled();
	});

	it("discard during recording cancels without transcribing", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		ctx.start.resolve();
		await ctx.flush();
		act(() => ctx.result.current.discard());
		expect(ctx.recorder.cancel).toHaveBeenCalled();
		expect(ctx.recorder.stop).not.toHaveBeenCalled();
		expect(ctx.result.current.state).toEqual({ phase: "idle" });
	});

	it("unmount during recording calls cancel", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		ctx.start.resolve();
		await ctx.flush();
		ctx.unmount();
		expect(ctx.recorder.cancel).toHaveBeenCalled();
		expect(ctx.send).not.toHaveBeenCalled();
	});

	it("unmount during transcribing calls cancel", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		ctx.start.resolve();
		await ctx.flush();
		act(() => ctx.result.current.release());
		ctx.unmount();
		expect(ctx.recorder.cancel).toHaveBeenCalled();
	});

	it("can record again after a discard", async () => {
		const ctx = setup();
		await toReview(ctx);
		act(() => ctx.result.current.discard());
		expect(ctx.result.current.state).toEqual({ phase: "idle" });
		act(() => ctx.result.current.press());
		expect(ctx.create).toHaveBeenCalledTimes(2);
	});
});

describe("voice input failures", () => {
	it("reports nothing-heard and sends nothing", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		ctx.start.resolve();
		await ctx.flush();
		act(() => ctx.result.current.release());
		ctx.stop.resolve({ text: "", heardSpeech: false, locale: "en-US" });
		await ctx.flush();
		expect(ctx.result.current.state).toEqual({ phase: "failed", failure: { kind: "nothing-heard" } });

		act(() => ctx.result.current.confirm());
		expect(ctx.send).not.toHaveBeenCalled();
	});

	it("maps a microphone refusal from start to a failure", async () => {
		const { VoiceError } = await import("@/platform/speech");
		const ctx = setup();
		act(() => ctx.result.current.press());
		ctx.start.reject(new VoiceError({ kind: "microphone-refused" }));
		await ctx.flush();
		expect(ctx.result.current.state).toEqual({ phase: "failed", failure: { kind: "microphone-refused" } });
	});

	it("maps an unknown error to failed", async () => {
		const ctx = setup();
		act(() => ctx.result.current.press());
		ctx.start.resolve();
		await ctx.flush();
		act(() => ctx.result.current.release());
		ctx.stop.reject(new Error("boom"));
		await ctx.flush();
		expect(ctx.result.current.state).toEqual({ phase: "failed", failure: { kind: "failed" } });
	});

	it("fails closed with assistant-missing and never retries another target", async () => {
		const ctx = setup("assistant-missing");
		await toReview(ctx);
		act(() => ctx.result.current.confirm());
		await ctx.flush();
		expect(ctx.send).toHaveBeenCalledTimes(1);
		expect(ctx.result.current.state).toEqual({ phase: "failed", failure: { kind: "assistant-missing" } });
	});
});

describe("voice input confirm", () => {
	it("never calls send before confirm", async () => {
		const ctx = setup();
		await toReview(ctx);
		expect(ctx.result.current.state.phase).toBe("review");
		await act(async () => {
			await vi.advanceTimersByTimeAsync(60_000);
		});
		expect(ctx.send).not.toHaveBeenCalled();
	});

	it("sends the transcript on confirm", async () => {
		const ctx = setup();
		await toReview(ctx, "start the swarm");
		act(() => ctx.result.current.confirm());
		await ctx.flush();
		expect(ctx.send).toHaveBeenCalledExactlyOnceWith("start the swarm");
		expect(ctx.result.current.state).toEqual({ phase: "sent" });
	});

	it("sends the edited text instead of the transcript", async () => {
		const ctx = setup();
		await toReview(ctx, "start the swarn");
		act(() => ctx.result.current.confirm("start the swarm"));
		await ctx.flush();
		expect(ctx.send).toHaveBeenCalledExactlyOnceWith("start the swarm");
	});

	it("ignores confirm outside review", async () => {
		const ctx = setup();
		act(() => ctx.result.current.confirm("sneaky"));
		act(() => ctx.result.current.press());
		act(() => ctx.result.current.confirm("sneaky"));
		ctx.start.resolve();
		await ctx.flush();
		act(() => ctx.result.current.confirm("sneaky"));
		act(() => ctx.result.current.release());
		act(() => ctx.result.current.confirm("sneaky"));
		await ctx.flush();
		expect(ctx.send).not.toHaveBeenCalled();
	});

	it("sends once when confirm is pressed twice", async () => {
		const ctx = setup();
		await toReview(ctx);
		act(() => {
			ctx.result.current.confirm();
			ctx.result.current.confirm();
		});
		await ctx.flush();
		expect(ctx.send).toHaveBeenCalledTimes(1);
	});

	it("does not send after discard", async () => {
		const ctx = setup();
		await toReview(ctx);
		act(() => ctx.result.current.discard());
		act(() => ctx.result.current.confirm());
		await ctx.flush();
		expect(ctx.send).not.toHaveBeenCalled();
	});
});
