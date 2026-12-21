import { desktop } from "@chain/sdk";
import type { ChainError } from "@chain/sdk";

import { createAssistantSpeechGate } from "./speech-gate";

export type VoiceFailure =
	| { kind: "microphone-refused" }
	| { kind: "speech-refused"; setting: "speech-recognition" | "dictation" }
	| { kind: "locale-unsupported"; locale: string }
	| { kind: "model-download" }
	| { kind: "busy" }
	| { kind: "no-input-device" }
	| { kind: "failed" };

export class VoiceError extends Error {
	constructor(readonly failure: VoiceFailure) {
		super(failure.kind);
	}
}

export type VoiceTranscript = { text: string; heardSpeech: boolean; locale: string };

export interface VoiceRecorder {
	start(): Promise<void>;
	stop(): Promise<VoiceTranscript>;
	cancel(): Promise<void>;
}

const DEFAULT_MAX_MS = 60_000;
const LEVEL_POLL_MS = 100;
const DEAF_POLLS = 10;

function fileExtension(mimeType: string) {
	if (mimeType.includes("mp4")) return "m4a";
	if (mimeType.includes("ogg")) return "ogg";
	return "webm";
}

function toVoiceFailure(error: unknown, locale: string): VoiceFailure {
	if ((error as Error | null)?.name === "NotAllowedError") return { kind: "microphone-refused" };
	if ((error as Error | null)?.name === "NotFoundError") return { kind: "no-input-device" };

	const { code, reason, message } = (error ?? {}) as Partial<ChainError>;

	switch (`${code}:${reason}`) {
		case "PERMISSION_DENIED:microphone":
			return { kind: "microphone-refused" };
		case "PERMISSION_DENIED:speech-recognition":
			return { kind: "speech-refused", setting: "speech-recognition" };
		case "PERMISSION_DENIED:dictation":
			return { kind: "speech-refused", setting: "dictation" };
		case "UNSUPPORTED:locale":
			return { kind: "locale-unsupported", locale };
		case "UNAVAILABLE:busy":
			return { kind: "busy" };
		case "UNAVAILABLE:model-download":
			return { kind: "model-download" };
		case "NOT_FOUND:input-device":
			return { kind: "no-input-device" };
	}

	if (code === "UNAVAILABLE") return { kind: "busy" };
	if (code === "PERMISSION_DENIED") {
		return {
			kind: "speech-refused",
			setting: /dictation|siri/i.test(message ?? "") ? "dictation" : "speech-recognition",
		};
	}
	if (code === "UNSUPPORTED") return { kind: "locale-unsupported", locale };

	return { kind: "failed" };
}

function watchSpeech(stream: MediaStream, onEnd?: (heard: boolean) => void, onLevel?: (level: number | null) => void) {
	if (typeof AudioContext === "undefined") {
		onLevel?.(null);
		return () => {};
	}
	const context = new AudioContext();
	const analyser = context.createAnalyser();
	analyser.fftSize = 1024;
	context.createMediaStreamSource(stream).connect(analyser);
	const samples = new Float32Array(analyser.fftSize);
	const gate = onEnd && createAssistantSpeechGate();
	let silentPolls = 0;
	const timer = setInterval(() => {
		analyser.getFloatTimeDomainData(samples);
		let sum = 0;
		for (const sample of samples) sum += sample ** 2;
		const level = Math.sqrt(sum / samples.length);
		// A working microphone always carries some noise; exact silence means nothing is arriving.
		silentPolls = level === 0 ? silentPolls + 1 : 0;
		const deaf =
			silentPolls >= DEAF_POLLS || context.state !== "running" || stream.getAudioTracks().some((track) => track.muted);
		onLevel?.(deaf ? null : level);
		const result = gate?.(level, Date.now());
		if (!result) return;
		clearInterval(timer);
		onEnd?.(result === "heard");
	}, LEVEL_POLL_MS);
	return () => {
		clearInterval(timer);
		void context.close().catch(() => {});
	};
}

export function createVoiceRecorder(options?: {
	locale?: string;
	vocabulary?: string[];
	maxMs?: number;
	onSpeechEnd?: (heard: boolean) => void;
	onLevel?: (level: number | null) => void;
}): VoiceRecorder {
	const maxMs = options?.maxMs ?? DEFAULT_MAX_MS;
	const requestedLocale = options?.locale ?? "";

	let stream: MediaStream | null = null;
	let recorder: MediaRecorder | null = null;
	let chunks: Blob[] = [];
	let limitTimer: ReturnType<typeof setTimeout> | undefined;
	let stopped: Promise<Blob> | null = null;
	let starting = false;
	let cancelledWhileStarting = false;
	let tempPath: string | null = null;
	let unwatch: (() => void) | undefined;

	function releaseMicrophone() {
		clearTimeout(limitTimer);
		unwatch?.();
		unwatch = undefined;
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
	}

	function stopRecording(): Promise<Blob> {
		if (stopped !== null) return stopped;
		const active = recorder;
		if (!active) return Promise.reject(new VoiceError({ kind: "failed" }));

		stopped = new Promise<Blob>((resolve) => {
			active.addEventListener(
				"stop",
				() => {
					releaseMicrophone();
					resolve(new Blob(chunks, { type: active.mimeType }));
				},
				{ once: true },
			);
			if (active.state === "inactive") active.dispatchEvent(new Event("stop"));
			else active.stop();
		});

		return stopped;
	}

	async function deleteTempFile() {
		const path = tempPath;
		tempPath = null;
		if (!path) return;
		try {
			await desktop.folders.delete(path);
		} catch {
			// The OS may already have cleared the temp folder; nothing is left to remove.
		}
	}

	function reset() {
		releaseMicrophone();
		recorder = null;
		chunks = [];
		stopped = null;
	}

	return {
		async start() {
			if (recorder || starting) throw new VoiceError({ kind: "failed" });
			starting = true;
			cancelledWhileStarting = false;

			try {
				stream = await navigator.mediaDevices.getUserMedia({ audio: true });
				if (cancelledWhileStarting) {
					releaseMicrophone();
					return;
				}
				recorder = new MediaRecorder(stream);
				chunks = [];
				recorder.addEventListener("dataavailable", (event) => {
					if (event.data.size > 0) chunks.push(event.data);
				});
				recorder.start();
				if (options?.onSpeechEnd || options?.onLevel)
					unwatch = watchSpeech(stream, options.onSpeechEnd, options.onLevel);
				limitTimer = setTimeout(() => {
					void stopRecording();
				}, maxMs);
			} catch (error) {
				reset();
				throw new VoiceError(toVoiceFailure(error, requestedLocale));
			} finally {
				starting = false;
			}
		},

		async stop() {
			const mimeType = recorder?.mimeType ?? "";

			try {
				const audio = await stopRecording();
				const bytes = new Uint8Array(await audio.arrayBuffer());
				if (bytes.length === 0) return { text: "", heardSpeech: false, locale: requestedLocale };

				const folder = await desktop.folders.appFolder("temp");
				tempPath = `${folder.path}/voice-${crypto.randomUUID()}.${fileExtension(mimeType)}`;
				await desktop.folders.writeBytes(tempPath, bytes);

				const result = await desktop.speech.transcribe(
					{ path: tempPath },
					{ ...(requestedLocale && { locale: requestedLocale }), vocabulary: options?.vocabulary },
				);
				const text = result.text.trim();

				return { text, heardSpeech: text.length > 0, locale: result.locale };
			} catch (error) {
				throw error instanceof VoiceError ? error : new VoiceError(toVoiceFailure(error, requestedLocale));
			} finally {
				await deleteTempFile();
				reset();
			}
		},

		async cancel() {
			cancelledWhileStarting = starting;
			const active = recorder;
			if (active && active.state !== "inactive") {
				active.stop();
			}
			reset();
			await deleteTempFile();
		},
	};
}
