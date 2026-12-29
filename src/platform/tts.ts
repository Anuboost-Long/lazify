import { desktop } from "@chain/sdk";
import type { ChainError, ModelManifest, TtsModelConfig } from "@chain/sdk";

import type { VoiceEffect } from "@/features/agents/lib/assistant/say/voice-output";

// desktop.tts only runs in a build with package.json "chain.gpl": true, because it links espeak-ng.
// Every download is pinned by size and hash: a file that changes upstream fails the install with
// INTEGRITY_FAILED until its pin is updated here.
const RELEASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models";

type VoiceModel = {
	manifest: { id: string; sizeBytes: number } | (ModelManifest & { sizeBytes: number });
	config: TtsModelConfig;
};

const KOKORO: VoiceModel = {
	manifest: {
		id: "kokoro-en",
		url: `${RELEASE}/kokoro-int8-en-v0_19.tar.bz2`,
		sha256: "c9f0dd393615805b0bab050c340834d5e684e732aec91c0e860cd30e982c08bd",
		sizeBytes: 103_248_205,
	},
	config: {
		type: "kokoro",
		model: "model.int8.onnx",
		voices: "voices.bin",
		tokens: "tokens.txt",
		dataDir: "espeak-ng-data",
	},
};
const IDLE_UNLOAD_MS = 60_000;
const IMPORTED_KEY = "lazify.imported-voices";

const POCKET: VoiceModel = {
	manifest: {
		id: "pocket-tts-int8",
		url: `${RELEASE}/sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2`,
		sha256: "f4da7c7bd465f7b91e89191487fe90504396a51d6f0bcf94d0787633e2657293",
		sizeBytes: 98_337_865,
	},
	config: {
		type: "pocket",
		lmFlow: "lm_flow.int8.onnx",
		lmMain: "lm_main.int8.onnx",
		encoder: "encoder.onnx",
		decoder: "decoder.int8.onnx",
		textConditioner: "text_conditioner.onnx",
		vocabJson: "vocab.json",
		tokenScoresJson: "token_scores.json",
	},
};

interface ImportedVoice {
	id: string;
	name: string;
	language: string;
	reference?: string;
	modelId?: string;
	sizeBytes?: number;
	config?: TtsModelConfig;
	seed?: number;
	credit?: string;
	effect?: VoiceEffect;
}

const isImportedVoice = (saved: unknown): saved is ImportedVoice =>
	typeof (saved as Partial<ImportedVoice> | null)?.id === "string";

function readImported(): ImportedVoice[] {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(IMPORTED_KEY) ?? "[]");
		return Array.isArray(saved) ? saved.filter(isImportedVoice) : [];
	} catch {
		return [];
	}
}

const writeImported = (voices: ImportedVoice[]) => localStorage.setItem(IMPORTED_KEY, JSON.stringify(voices));

const GEORGE = { id: "george", name: "George", language: "en-GB", model: KOKORO, speaker: 9 };

const catalog = () => [
	GEORGE,
	...readImported().map(({ id, name, language, credit, modelId, sizeBytes, config }) => ({
		id,
		name,
		language,
		credit,
		model: modelId && config ? { manifest: { id: modelId, sizeBytes: sizeBytes ?? 0 }, config } : POCKET,
	})),
];

export const listVoices = () =>
	catalog().map(({ id, name, language, model, ...rest }) => ({
		id,
		name,
		language,
		sizeBytes: model.manifest.sizeBytes,
		credit: "credit" in rest ? rest.credit : undefined,
	}));

export const DEFAULT_VOICE_ID = GEORGE.id;

export const isKnownVoice = (voiceId: string) => catalog().some((candidate) => candidate.id === voiceId);

function voiceOf(voiceId: string) {
	const found = catalog().find((candidate) => candidate.id === voiceId);
	if (!found) throw new Error(`Unknown voice ${voiceId}`);
	return found;
}

function speechOptions(voiceId: string, speed = 1) {
	const { model } = voiceOf(voiceId);
	const pace = speed === 1 ? {} : { speed };
	const imported = readImported().find((candidate) => candidate.id === voiceId);
	if (!imported) return { modelId: model.manifest.id, config: model.config, voice: GEORGE.speaker, ...pace };
	if (!imported.reference) return { modelId: model.manifest.id, config: model.config, ...pace };
	return {
		modelId: model.manifest.id,
		config: model.config,
		reference: { file: imported.reference },
		...pace,
		...(imported.seed === undefined ? {} : { seed: imported.seed }),
	};
}

export const voiceEffect = (voiceId: string) => readImported().find((candidate) => candidate.id === voiceId)?.effect;

export async function pickVoiceFiles() {
	const picked = await desktop.files.pick({ multiple: true });
	return picked.map(({ name, bytes }) => ({ name, bytes }));
}

const MAX_DROPPED_BYTES = 21_000_000;
const MAX_FOLDER_FILE_BYTES = 250_000_000;
const MAX_FOLDER_FILES = 1000;

type PackFiles = { name: string; bytes: Uint8Array }[];

async function readFolderFiles(root: string): Promise<PackFiles> {
	const entries = (await desktop.folders.list(root, { recursive: true })).filter(({ kind }) => kind === "file");
	if (entries.length > MAX_FOLDER_FILES) throw new Error("too many files");
	return Promise.all(
		entries.map(async ({ path }) => ({
			name: path
				.slice(root.length)
				.replace(/^[\\/]/, "")
				.replaceAll("\\", "/"),
			bytes: await desktop.folders.readBytes(path, { maxBytes: MAX_FOLDER_FILE_BYTES }),
		})),
	);
}

export type VoiceFolder = { files: PackFiles; folderId: string };

export async function pickVoiceFolder(): Promise<VoiceFolder | null> {
	const [grant] = await desktop.folders.pick({ files: false });
	if (!grant) return null;
	try {
		return { files: await readFolderFiles(grant.path), folderId: grant.id };
	} catch (error) {
		await releaseVoiceFolder(grant.id);
		throw error;
	}
}

export const releaseVoiceFolder = (folderId: string) => desktop.folders.revoke(folderId).catch(() => undefined);

export function onVoiceFilesDropped(callback: (files: PackFiles | null, folderId?: string) => void) {
	return desktop.folders.onDrop(async (grants) => {
		const folder = grants.find(({ kind }) => kind === "folder");
		const kept = new Set<string>();
		try {
			if (folder) {
				kept.add(folder.id);
				callback(await readFolderFiles(folder.path), folder.id);
				return;
			}
			const files = await Promise.all(
				grants.map(async ({ path }) => ({
					name: path.split(/[\\/]/).pop() ?? path,
					bytes: await desktop.folders.readBytes(path, { maxBytes: MAX_DROPPED_BYTES }),
				})),
			);
			callback(files);
		} catch {
			kept.clear();
			callback(null);
		} finally {
			await Promise.all(grants.filter(({ id }) => !kept.has(id)).map(({ id }) => releaseVoiceFolder(id)));
		}
	});
}

export const onVoiceFilesDragging = (callback: (dragging: boolean) => void) =>
	desktop.folders.onDrag((event) => {
		if (event.kind === "start") callback(true);
		else if (event.kind === "end") callback(false);
	});

export async function importVoice(
	voice: { name: string; language: string; seed?: number; credit?: string; effect?: VoiceEffect },
	reference: { bytes: Uint8Array; extension: string },
) {
	const file = await desktop.files.write(reference.bytes, { extension: reference.extension });
	const id = newVoiceId(voice.name);
	writeImported([...readImported(), { id, reference: file, ...voice }]);
	return id;
}

const newVoiceId = (name: string) =>
	`${
		name
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "")
			.slice(0, 40) || "voice"
	}-${crypto.randomUUID().slice(0, 6)}`;

async function sha256Hex(bytes: Uint8Array) {
	const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function importTrainedVoice(
	voice: { name: string; language: string; credit?: string; effect?: VoiceEffect },
	trained: { model: string; tokens: string; dataDir: string; files: PackFiles },
	folderId: string,
) {
	const id = newVoiceId(voice.name);
	const files = await Promise.all(
		trained.files.map(async ({ name, bytes }) => ({ path: name, sha256: await sha256Hex(bytes) })),
	);
	const installed = await desktop.models.install({ id, local: { folderId, files } });
	const { model, tokens, dataDir } = trained;
	writeImported([
		...readImported(),
		{ id, modelId: id, sizeBytes: installed.sizeBytes, config: { type: "vits", model, tokens, dataDir }, ...voice },
	]);
	return id;
}

export async function installedVoices() {
	const installed = new Set((await desktop.models.list()).map((model) => model.id));
	return catalog()
		.filter(({ model }) => installed.has(model.manifest.id))
		.map(({ id }) => id);
}

export async function installVoice(voiceId: string, onProgress: (fraction: number) => void) {
	const { manifest } = voiceOf(voiceId).model;
	if (!("url" in manifest)) return;
	await desktop.models.install(manifest, (received, total) => {
		if (total) onProgress(received / total);
	});
}

export const cancelVoiceInstall = (voiceId: string) => desktop.models.cancel(voiceOf(voiceId).model.manifest.id);
export async function removeVoice(voiceId: string) {
	const imported = readImported().find((candidate) => candidate.id === voiceId);
	if (!imported) return desktop.models.remove(voiceOf(voiceId).model.manifest.id);
	writeImported(readImported().filter((candidate) => candidate.id !== voiceId));
	if (imported.modelId) await desktop.models.remove(imported.modelId);
	else if (imported.reference) await desktop.files.delete(imported.reference);
}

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
	const { model } = voiceOf(voiceId);
	await desktop.tts.voices(model.manifest.id, model.config);
	await desktop.tts.setIdleUnload(IDLE_UNLOAD_MS);
}

export async function synthesizeSpeech(text: string, voiceId: string, speed = 1) {
	const reference = await desktop.tts.synthesize(text, speechOptions(voiceId, speed));
	try {
		return await desktop.files.read(reference);
	} finally {
		void desktop.files.delete(reference).catch(() => undefined);
	}
}

export const streamSpeech = (text: string, voiceId: string, speed = 1) =>
	desktop.tts.stream(text, speechOptions(voiceId, speed));
