import {
	cancelVoiceInstall,
	DEFAULT_VOICE_ID,
	installedVoices,
	installVoice,
	loadVoice,
	removeVoice,
	synthesizeSpeech,
	voiceInstallFailure,
} from "@/platform/tts";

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
let audio: HTMLAudioElement | null = null;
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
		return localStorage.getItem(VOICE_KEY) ?? DEFAULT_VOICE_ID;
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

export function stopSpeaking() {
	utterance += 1;
	if (audio) {
		audio.pause();
		URL.revokeObjectURL(audio.src);
		audio = null;
	}
	if (state.speaking) update({ speaking: false });
}

export async function speak(text: string) {
	if (!state.enabled) return;
	stopSpeaking();
	const mine = utterance;
	update({ speaking: true });
	try {
		const wav = await synthesizeSpeech(text, state.voiceId);
		if (mine !== utterance) return;
		audio = new Audio(URL.createObjectURL(new Blob([wav as BlobPart], { type: "audio/wav" })));
		audio.onended = audio.onerror = () => {
			if (mine === utterance) stopSpeaking();
		};
		await audio.play();
	} catch {
		if (mine === utterance) stopSpeaking();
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
	localStorage.setItem(ENABLED_KEY, "true");
	update({ enabled: true, setup: null });
}

export const turnOnSpokenReplies = () => enable(false);
export const downloadVoice = () => enable(true);
export const cancelVoiceSetup = () => update({ setup: null });

export function turnOffSpokenReplies() {
	stopSpeaking();
	localStorage.setItem(ENABLED_KEY, "false");
	update({ enabled: false, setup: null });
}

export function chooseVoice(voiceId: string) {
	stopSpeaking();
	localStorage.setItem(VOICE_KEY, voiceId);
	update({ voiceId });
}

export async function addVoice(voiceId: string) {
	if (isDownloading(voiceId)) return;
	await install(voiceId).catch(() => undefined);
	if (state.voices[voiceId] === "installed" && state.voices[state.voiceId] !== "installed") chooseVoice(voiceId);
}

export const cancelVoiceDownload = cancelVoiceInstall;

export async function deleteVoice(voiceId: string) {
	if (voiceId === state.voiceId) turnOffSpokenReplies();
	await removeVoice(voiceId).catch(() => undefined);
	setVoice(voiceId);
	await refreshVoices();
}
