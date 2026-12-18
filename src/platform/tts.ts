import { desktop } from "@chain/sdk";
import type { ChainError, ModelManifest, TtsModelConfig } from "@chain/sdk";

// Each Piper voice is its own pack on sherpa-onnx's tts-models release, so only the
// chosen one is downloaded. That release re-uploads files: a pin that stops matching
// fails the download with INTEGRITY_FAILED until size and hash are updated here.
// desktop.tts only runs in a build with package.json "chain.gpl": true, because it links espeak-ng.
const RELEASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models";
const PACKS = [
	{
		file: "en_US-lessac-medium",
		name: "Lessac",
		sizeBytes: 67_230_653,
		sha256: "9e3febfacf0abf4270172d2958bcec246032b7e88efc2720840cc80c93de334e",
	},
	{
		file: "en_US-ryan-medium",
		name: "Ryan",
		sizeBytes: 67_213_100,
		sha256: "c546af78b6395b4e7c4ce1ed899438b64426a362f5d4ec5fecd090ded9ad7505",
	},
	{
		file: "en_US-amy-medium",
		name: "Amy",
		sizeBytes: 67_223_746,
		sha256: "9a5d1fc497f85e8022b785bff5f8105203b1e33099ee6265203efc70b0cb0264",
	},
	{
		file: "en_GB-alba-medium",
		name: "Alba",
		sizeBytes: 67_212_349,
		sha256: "fcd45962906933eec4431d3688f7d74aaac8713c87c6717f91fd3b23463aa1a1",
	},
	{
		file: "en_GB-alan-medium",
		name: "Alan",
		sizeBytes: 67_220_121,
		sha256: "a48d4017da0f77668b27bed63fe6e04dd64c6397e1fadad4f460efb0ef7c9012",
	},
];
const IDLE_UNLOAD_MS = 60_000;

export const VOICES = PACKS.map(({ file, name, sizeBytes }) => ({
	id: `piper-${file.toLowerCase().replace("_", "-")}`,
	name,
	language: file.slice(0, 5).replace("_", "-"),
	sizeBytes,
}));
export const DEFAULT_VOICE_ID = VOICES[0].id;

function pack(voiceId: string) {
	const found = PACKS[VOICES.findIndex((voice) => voice.id === voiceId)];
	if (!found) throw new Error(`Unknown voice ${voiceId}`);
	return found;
}

function manifest(voiceId: string): ModelManifest {
	const { file, sizeBytes, sha256 } = pack(voiceId);
	return { id: voiceId, url: `${RELEASE}/vits-piper-${file}.tar.bz2`, sha256, sizeBytes };
}

function config(voiceId: string): TtsModelConfig {
	return { type: "vits", model: `${pack(voiceId).file}.onnx`, tokens: "tokens.txt", dataDir: "espeak-ng-data" };
}

export async function installedVoices() {
	const installed = new Set((await desktop.models.list()).map((model) => model.id));
	return VOICES.map((voice) => voice.id).filter((id) => installed.has(id));
}

export async function installVoice(voiceId: string, onProgress: (fraction: number) => void) {
	await desktop.models.install(manifest(voiceId), (received, total) => {
		if (total) onProgress(received / total);
	});
}

export const cancelVoiceInstall = (voiceId: string) => desktop.models.cancel(voiceId);
export const removeVoice = (voiceId: string) => desktop.models.remove(voiceId);

export function voiceInstallFailure(error: unknown) {
	switch ((error as Partial<ChainError> | null)?.code) {
		case "CANCELLED":
			return null;
		case "INTEGRITY_FAILED":
			return "changed";
		default:
			return "download";
	}
}

export async function loadVoice(voiceId: string) {
	await desktop.tts.voices(voiceId, config(voiceId));
	await desktop.tts.setIdleUnload(IDLE_UNLOAD_MS);
}

export async function synthesizeSpeech(text: string, voiceId: string) {
	const reference = await desktop.tts.synthesize(text, { modelId: voiceId, config: config(voiceId) });
	try {
		return await desktop.files.read(reference);
	} finally {
		void desktop.files.delete(reference).catch(() => undefined);
	}
}
