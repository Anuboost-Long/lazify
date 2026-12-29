import {
	cancelVoiceInstall,
	DEFAULT_VOICE_ID,
	installedVoices,
	importTrainedVoice,
	importVoice,
	installVoice,
	isKnownVoice,
	loadVoice,
	pickVoiceFiles,
	pickVoiceFolder,
	releaseVoiceFolder,
	removeVoice,
	streamSpeech,
	synthesizeSpeech,
	voiceEffect,
	voiceInstallFailure,
} from "@/platform/tts";

import { assistantSettings } from "../assistant-settings";
import { speakableText } from "./speakable-text";
import { createVoiceOutput, startDelay } from "./voice-output";
import { parseVoicePack, type PackFile, type PackProblem } from "./voice-pack";

type InstallFailure = NonNullable<ReturnType<typeof voiceInstallFailure>>;

export type VoiceSetup =
	{ step: "confirm" } | { step: "downloading"; percent: number } | { step: "failed"; reason: InstallFailure | "voice" };

export type VoiceStatus = "installed" | { percent: number } | { failed: InstallFailure };

export interface SpokenReplies {
	enabled: boolean;
	speaking: boolean;
	setup: VoiceSetup | null;
	voiceId: string;
	voices: Readonly<Record<string, VoiceStatus>>;
}

const ENABLED_KEY = "lazify.assistant-spoken-replies";
const VOICE_KEY = "lazify.assistant-voice";
const listeners = new Set<() => void>();
const save = (key: string, value: string) => {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Kept for this session even when storage is unavailable.
	}
};
let audio: HTMLAudioElement | null = null;
let output: ReturnType<typeof createVoiceOutput> | null = null;
let stream: { cancel(): Promise<void> } | null = null;
let utterance = 0;

function readEnabled() {
	try {
		return localStorage.getItem(ENABLED_KEY) === "true";
	} catch {
		return false;
	}
}

function readVoiceId() {
	try {
		const saved = localStorage.getItem(VOICE_KEY);
		return saved && isKnownVoice(saved) ? saved : DEFAULT_VOICE_ID;
	} catch {
		return DEFAULT_VOICE_ID;
	}
}

let state: SpokenReplies = {
	enabled: readEnabled(),
	speaking: false,
	setup: null,
	voiceId: readVoiceId(),
	voices: {},
};

export const spokenReplies = () => state;

export function subscribeSpokenReplies(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function update(patch: Partial<SpokenReplies>) {
	state = { ...state, ...patch };
	for (const listener of listeners) listener();
}

function releaseStream() {
	void stream?.cancel().catch(() => undefined);
	stream = null;
	output?.close();
	output = null;
}

export function stopSpeaking() {
	if (state.speaking) console.debug("[speech] stopped by", new Error().stack?.split("\n").slice(2, 5).join(" | "));
	utterance += 1;
	releaseStream();
	if (audio) {
		audio.pause();
		URL.revokeObjectURL(audio.src);
		audio = null;
	}
	if (state.speaking) update({ speaking: false });
}

async function speakStreaming(text: string, mine: number) {
	const { speed, volume } = assistantSettings();
	const speech = await streamSpeech(text, state.voiceId, speed);
	if (mine !== utterance) {
		void speech.cancel().catch(() => undefined);
		return true;
	}
	stream = speech;
	output = createVoiceOutput(speech.sampleRate, voiceEffect(state.voiceId), volume);
	const playing = output;
	const generatingSince = performance.now();
	let started = false;
	try {
		for await (const chunk of speech) {
			if (mine !== utterance) return true;
			console.debug("[speech] chunk", {
				seconds: +(chunk.length / speech.sampleRate).toFixed(2),
				afterMs: Math.round(performance.now() - generatingSince),
			});
			playing.play(
				chunk,
				started
					? 0
					: startDelay(text.length, chunk.length / speech.sampleRate, (performance.now() - generatingSince) / 1000),
			);
			started = true;
		}
		await playing.finished();
	} catch (error) {
		console.warn("[speech] stream failed", { started, error });
		if (!started) throw error;
	}
	if (mine === utterance) stopSpeaking();
	return true;
}

export async function speak(line: string) {
	if (!state.enabled) return;
	const text = speakableText(line);
	stopSpeaking();
	const mine = utterance;
	update({ speaking: true });
	try {
		if (await speakStreaming(text, mine).catch(() => false)) return;
		if (mine !== utterance) return;
		releaseStream();
		const { speed, volume } = assistantSettings();
		const wav = await synthesizeSpeech(text, state.voiceId, speed);
		if (mine !== utterance) return;
		audio = new Audio(URL.createObjectURL(new Blob([wav as BlobPart], { type: "audio/wav" })));
		audio.volume = volume;
		audio.onended = () => {
			if (mine === utterance) stopSpeaking();
		};
		audio.onerror = () => {
			if (mine !== utterance) return;
			stopSpeaking();
			update({ setup: { step: "failed", reason: "voice" } });
		};
		await audio.play();
	} catch {
		if (mine !== utterance) return;
		stopSpeaking();
		update({ setup: { step: "failed", reason: "voice" } });
	}
}

function setVoice(voiceId: string, status?: VoiceStatus) {
	const { [voiceId]: _previous, ...voices } = state.voices;
	update({ voices: status ? { ...voices, [voiceId]: status } : voices });
}

function isDownloading(voiceId: string) {
	const status = state.voices[voiceId];
	return typeof status === "object" && "percent" in status;
}

export async function refreshVoices() {
	const installed = await installedVoices();
	const voices = Object.fromEntries(Object.entries(state.voices).filter(([, status]) => status !== "installed"));
	for (const id of installed) if (!isDownloading(id)) voices[id] = "installed";
	update({ voices });
}

async function install(voiceId: string, onPercent?: (percent: number) => void) {
	setVoice(voiceId, { percent: 0 });
	try {
		await installVoice(voiceId, (fraction) => {
			const percent = Math.round(fraction * 100);
			const status = state.voices[voiceId];
			if (typeof status !== "object" || !("percent" in status) || status.percent === percent) return;
			setVoice(voiceId, { percent });
			onPercent?.(percent);
		});
	} catch (error) {
		const failed = voiceInstallFailure(error);
		setVoice(voiceId, failed ? { failed } : undefined);
		throw error;
	}
	setVoice(voiceId, "installed");
}

async function enable(mayDownload: boolean) {
	const { voiceId } = state;
	if (isDownloading(voiceId)) return;
	update({ setup: null });
	try {
		await refreshVoices();
		if (state.voices[voiceId] !== "installed") {
			if (!mayDownload) return update({ setup: { step: "confirm" } });
			update({ setup: { step: "downloading", percent: 0 } });
			try {
				await install(voiceId, (percent) => update({ setup: { step: "downloading", percent } }));
			} catch (error) {
				const reason = voiceInstallFailure(error);
				return update({ setup: reason && { step: "failed", reason } });
			}
		}
		await loadVoice(voiceId);
	} catch {
		return update({ setup: { step: "failed", reason: "voice" } });
	}
	save(ENABLED_KEY, "true");
	update({ enabled: true, setup: null });
}

export const turnOnSpokenReplies = () => enable(false);
export const downloadVoice = () => enable(true);
export const cancelVoiceSetup = () => update({ setup: null });

export function turnOffSpokenReplies() {
	stopSpeaking();
	save(ENABLED_KEY, "false");
	update({ enabled: false, setup: null });
}

export function chooseVoice(voiceId: string) {
	stopSpeaking();
	save(VOICE_KEY, voiceId);
	update({ voiceId });
}

export async function addVoice(voiceId: string) {
	if (isDownloading(voiceId)) return;
	await install(voiceId).catch(() => undefined);
	if (state.voices[voiceId] === "installed" && state.voices[state.voiceId] !== "installed") chooseVoice(voiceId);
}

export const cancelVoiceDownload = cancelVoiceInstall;

export async function importVoiceFiles(files: readonly PackFile[], folderId?: string): Promise<PackProblem | null> {
	try {
		const pack = parseVoicePack(files);
		if (pack.problem) return pack.problem;
		if ("trained" in pack) {
			if (!folderId) return "trained-needs-folder";
			await importTrainedVoice(pack.voice, pack.trained, folderId);
		} else await importVoice(pack.voice, pack.reference);
		await refreshVoices();
		return null;
	} finally {
		if (folderId) await releaseVoiceFolder(folderId);
	}
}

export async function importVoicePack(): Promise<PackProblem | "cancelled" | null> {
	const files = await pickVoiceFiles();
	return files.length ? importVoiceFiles(files) : "cancelled";
}

export async function importVoiceFolder(): Promise<PackProblem | "cancelled" | null> {
	const folder = await pickVoiceFolder();
	return folder?.files.length ? importVoiceFiles(folder.files, folder.folderId) : "cancelled";
}

export async function deleteVoice(voiceId: string) {
	if (voiceId === state.voiceId) turnOffSpokenReplies();
	await removeVoice(voiceId).catch(() => undefined);
	setVoice(voiceId);
	await refreshVoices();
}
