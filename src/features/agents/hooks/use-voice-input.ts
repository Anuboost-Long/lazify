import { useCallback, useEffect, useRef, useState } from "react";

import type { VoiceFailure, VoiceRecorder } from "@/platform/speech";
import { correctSpeechVocabulary, joinSpeech } from "@/platform/speech-gate";
import { markStage } from "@/shared/lib/agents/assistant-timing";

export type VoiceState =
	| { phase: "idle" }
	| { phase: "recording"; elapsedMs: number }
	| { phase: "transcribing" }
	| { phase: "review"; text: string }
	| { phase: "sent" }
	| { phase: "failed"; failure: VoiceFailure | { kind: "nothing-heard" } | { kind: "assistant-missing" } };

type Failure = Extract<VoiceState, { phase: "failed" }>["failure"];

const TICK_MS = 100;

function toFailure(error: unknown): Failure {
	const failure = (error as { failure?: VoiceFailure } | null)?.failure;
	return failure ?? { kind: "failed" };
}

export function useVoiceInput(deps: {
	recorder: () => VoiceRecorder;
	send: (text: string) => Promise<"sent" | "assistant-missing">;
}): {
	state: VoiceState;
	press(): void;
	release(): void;
	confirm(text?: string): void;
	discard(): void;
} {
	const [state, setState] = useState<VoiceState>({ phase: "idle" });
	const depsRef = useRef(deps);
	depsRef.current = deps;
	const phaseRef = useRef<VoiceState["phase"]>("idle");
	const sendingRef = useRef(false);
	const runRef = useRef(0);
	const recorderRef = useRef<VoiceRecorder | null>(null);
	const startedRef = useRef<Promise<void> | null>(null);
	const releasedRef = useRef(false);
	const fragmentRef = useRef("");
	const textRef = useRef("");

	const move = useCallback((next: VoiceState) => {
		phaseRef.current = next.phase;
		if (next.phase === "review") textRef.current = next.text;
		setState(next);
	}, []);

	const cancelRecorder = useCallback(() => {
		const recorder = recorderRef.current;
		recorderRef.current = null;
		startedRef.current = null;
		recorder?.cancel().catch(() => {});
	}, []);

	useEffect(() => {
		if (state.phase !== "recording") return;
		const startedAt = Date.now() - state.elapsedMs;
		const timer = setInterval(() => {
			setState((current) =>
				current.phase === "recording" ? { phase: "recording", elapsedMs: Date.now() - startedAt } : current,
			);
		}, TICK_MS);
		return () => clearInterval(timer);
	}, [state.phase]);

	useEffect(
		() => () => {
			runRef.current += 1;
			cancelRecorder();
			// React's development double-mount keeps this ref, so a recording cancelled here must not block the next press.
			if (phaseRef.current === "recording") phaseRef.current = "idle";
		},
		[cancelRecorder],
	);

	const finishRecording = useCallback(
		async (run: number, recorder: VoiceRecorder) => {
			move({ phase: "transcribing" });
			try {
				const transcript = await recorder.stop();
				if (run !== runRef.current) return;
				recorderRef.current = null;
				if (!transcript.heardSpeech || !transcript.text.trim()) {
					const held = fragmentRef.current;
					fragmentRef.current = "";
					if (held) move({ phase: "review", text: correctSpeechVocabulary(held) });
					else move({ phase: "failed", failure: { kind: "nothing-heard" } });
					return;
				}
				const { fragment, text } = joinSpeech(fragmentRef.current, transcript.text);
				fragmentRef.current = fragment;
				if (fragment) {
					move({ phase: "idle" });
					return;
				}
				const corrected = correctSpeechVocabulary(text);
				markStage("transcript-ready");
				move({ phase: "review", text: corrected });
			} catch (error) {
				if (run !== runRef.current) return;
				recorderRef.current = null;
				move({ phase: "failed", failure: toFailure(error) });
			}
		},
		[move],
	);

	const press = useCallback(() => {
		if (phaseRef.current !== "idle") return;
		const run = ++runRef.current;
		const recorder = depsRef.current.recorder();
		recorderRef.current = recorder;
		releasedRef.current = false;
		move({ phase: "recording", elapsedMs: 0 });
		const started = recorder.start();
		startedRef.current = started;
		started.catch((error) => {
			if (run !== runRef.current) return;
			recorderRef.current = null;
			move({ phase: "failed", failure: toFailure(error) });
		});
	}, [move]);

	const release = useCallback(() => {
		if (phaseRef.current !== "recording" || releasedRef.current) return;
		releasedRef.current = true;
		const recorder = recorderRef.current;
		const started = startedRef.current;
		if (!recorder || !started) return;
		const run = runRef.current;
		markStage("speech-end");
		move({ phase: "transcribing" });
		started.then(
			() => {
				if (run === runRef.current) void finishRecording(run, recorder);
			},
			() => {},
		);
	}, [finishRecording, move]);

	const discard = useCallback(() => {
		runRef.current += 1;
		fragmentRef.current = "";
		sendingRef.current = false;
		cancelRecorder();
		move({ phase: "idle" });
	}, [cancelRecorder, move]);

	const confirm = useCallback(
		(text?: string) => {
			if (phaseRef.current !== "review" || sendingRef.current) return;
			const message = (text ?? textRef.current).trim();
			if (!message) return;
			const run = runRef.current;
			sendingRef.current = true;
			depsRef.current.send(message).then(
				(result) => {
					if (run !== runRef.current) return;
					sendingRef.current = false;
					move(result === "sent" ? { phase: "sent" } : { phase: "failed", failure: { kind: "assistant-missing" } });
				},
				() => {
					if (run !== runRef.current) return;
					sendingRef.current = false;
					move({ phase: "failed", failure: { kind: "failed" } });
				},
			);
		},
		[move],
	);

	return { state, press, release, confirm, discard };
}
