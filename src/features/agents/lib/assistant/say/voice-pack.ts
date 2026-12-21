import type { EqBand, VoiceEffect } from "./voice-output";

const AUDIO_EXTENSIONS = ["wav", "mp3", "m4a", "flac", "ogg"];
const MAX_REFERENCE_BYTES = 20_000_000;
const MAX_SEED = 2_147_483_647;
const MAX_EQ_BANDS = 8;
const EQ_TYPES = ["lowshelf", "highshelf", "peaking"];
const MAX_MODEL_BYTES = 250_000_000;
const MAX_TRAINED_FILES = 1000;
const BLOCKED_EXTENSIONS = ["py", "pth", "pt", "pkl", "pickle", "sh", "js", "exe", "dll", "dylib", "so"];

export type PackProblem =
	| "no-manifest"
	| "unreadable"
	| "unsupported"
	| "incomplete"
	| "no-reference"
	| "bad-reference"
	| "bad-model"
	| "trained-needs-folder";

export interface PackFile {
	name: string;
	bytes: Uint8Array;
}

export interface ImportedVoiceDraft {
	name: string;
	language: string;
	seed?: number;
	credit?: string;
	effect?: VoiceEffect;
}

export interface TrainedModel {
	model: string;
	tokens: string;
	dataDir: string;
	sampleRate: number;
	files: PackFile[];
}

export type ParsedVoicePack =
	| { problem: PackProblem }
	| { problem?: undefined; voice: ImportedVoiceDraft; reference: { bytes: Uint8Array; extension: string } }
	| { problem?: undefined; voice: ImportedVoiceDraft; trained: TrainedModel };

const isText = (value: unknown, max: number): value is string =>
	typeof value === "string" && value.trim().length > 0 && value.length <= max;

const isNumberIn = (value: unknown, min: number, max: number): value is number =>
	typeof value === "number" && value >= min && value <= max;

function readBand(band: unknown): EqBand | null {
	const { type, hz, db, q } = (band ?? {}) as Record<string, unknown>;
	if (!EQ_TYPES.includes(type as string) || !isNumberIn(hz, 20, 20_000) || !isNumberIn(db, -24, 24)) return null;
	if (q !== undefined && !isNumberIn(q, 0.1, 10)) return null;
	return { type: type as EqBand["type"], hz, db, ...(q === undefined ? {} : { q }) };
}

// undefined: the pack has no effect. null: it has one that is not valid.
function readEffect(value: unknown): VoiceEffect | null | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== "object" || value === null) return null;
	const { eq, ring, drive, levelDb } = value as Record<string, unknown>;
	const effect: VoiceEffect = {};
	if (eq !== undefined) {
		if (!Array.isArray(eq) || eq.length > MAX_EQ_BANDS) return null;
		const bands = eq.map(readBand);
		if (bands.includes(null)) return null;
		effect.eq = bands as EqBand[];
	}
	if (ring !== undefined) {
		const { delayMs, mix } = (ring ?? {}) as Record<string, unknown>;
		if (!isNumberIn(delayMs, 0.5, 20) || !isNumberIn(mix, 0, 1)) return null;
		effect.ring = { delayMs, mix };
	}
	if (drive !== undefined) {
		if (!isNumberIn(drive, 0, 1)) return null;
		effect.drive = drive;
	}
	if (levelDb !== undefined) {
		if (!isNumberIn(levelDb, -24, 6)) return null;
		effect.levelDb = levelDb;
	}
	return effect;
}

function readManifest(file: PackFile): Record<string, unknown> | null {
	try {
		const parsed: unknown = JSON.parse(new TextDecoder().decode(file.bytes));
		return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

const isPlainPath = (value: string) =>
	!value.startsWith("/") &&
	!value.includes("\\") &&
	value.split("/").every((part) => part && part !== "." && part !== "..");

function readTrained(manifest: Record<string, unknown>, files: readonly PackFile[]): TrainedModel | PackProblem {
	const { model, tokens, dataDir, sampleRate } = manifest;
	if (
		!isText(model, 120) ||
		!model.endsWith(".onnx") ||
		!isText(tokens, 120) ||
		!tokens.endsWith(".txt") ||
		!isText(dataDir, 120) ||
		!isPlainPath(model) ||
		!isPlainPath(tokens) ||
		!isPlainPath(dataDir) ||
		!Number.isInteger(sampleRate) ||
		!isNumberIn(sampleRate, 8000, 48_000)
	)
		return "incomplete";
	const dataFiles = files.filter((file) => file.name.startsWith(`${dataDir}/`));
	const modelFile = files.find((file) => file.name === model);
	const tokensFile = files.find((file) => file.name === tokens);
	if (!modelFile || !tokensFile || dataFiles.length === 0) return "bad-model";
	const packFiles = [modelFile, tokensFile, ...dataFiles];
	const blocked = packFiles.some(
		(file) => !isPlainPath(file.name) || BLOCKED_EXTENSIONS.includes(file.name.split(".").pop()?.toLowerCase() ?? ""),
	);
	if (blocked || modelFile.bytes.length > MAX_MODEL_BYTES || packFiles.length > MAX_TRAINED_FILES) return "bad-model";
	return { model, tokens, dataDir, sampleRate: sampleRate as number, files: packFiles };
}

export function parseVoicePack(files: readonly PackFile[]): ParsedVoicePack {
	const manifestFile = files.find((file) => file.name === "voice.json");
	if (!manifestFile) return { problem: "no-manifest" };
	const manifest = readManifest(manifestFile);
	if (!manifest) return { problem: "unreadable" };
	if (manifest.version !== 1 || (manifest.kind !== "clone" && manifest.kind !== "trained"))
		return { problem: "unsupported" };

	const { name, language, license, credit, seed, reference } = manifest;
	const trained = manifest.kind === "trained";
	const effect = readEffect(manifest.effect);
	const seedValid =
		seed === undefined || (Number.isInteger(seed) && (seed as number) >= 0 && (seed as number) <= MAX_SEED);
	const creditValid = credit === undefined || isText(credit, 200);
	if (
		!isText(name, 40) ||
		typeof language !== "string" ||
		!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(language) ||
		!isText(license, 60) ||
		(!trained && !isText(reference, 120)) ||
		!seedValid ||
		!creditValid ||
		effect === null
	)
		return { problem: "incomplete" };

	const draft: ImportedVoiceDraft = {
		name: name.trim(),
		language,
		seed: seed as number | undefined,
		credit: credit as string | undefined,
		effect,
	};
	if (trained) {
		const model = readTrained(manifest, files);
		return typeof model === "string" ? { problem: model } : { voice: draft, trained: model };
	}

	const referenceFile = files.find((file) => file.name === reference);
	if (!referenceFile) return { problem: "no-reference" };
	const extension = referenceFile.name.split(".").pop()?.toLowerCase() ?? "";
	if (!AUDIO_EXTENSIONS.includes(extension) || referenceFile.bytes.length > MAX_REFERENCE_BYTES)
		return { problem: "bad-reference" };

	return { voice: draft, reference: { bytes: referenceFile.bytes, extension } };
}
