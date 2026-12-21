import { expect, it } from "vitest";

import { parseVoicePack, type PackFile } from "@/features/agents/lib/assistant/say/voice-pack";

const manifest = {
	version: 1,
	kind: "clone",
	name: " Ultron ",
	language: "en-US",
	license: "personal use",
	credit: "Voice engine: Pocket TTS, CC-BY-4.0",
	seed: 3,
	reference: "ultron.wav",
};
const json = (value: unknown): PackFile => ({
	name: "voice.json",
	bytes: new TextEncoder().encode(JSON.stringify(value)),
});
const recording = (name = "ultron.wav", size = 3): PackFile => ({ name, bytes: new Uint8Array(size) });

it("reads a clone pack into a voice and its recording", () => {
	expect(parseVoicePack([json(manifest), recording()])).toEqual({
		voice: { name: "Ultron", language: "en-US", seed: 3, credit: manifest.credit },
		reference: { bytes: new Uint8Array(3), extension: "wav" },
	});
});

it("allows a pack with no seed and no credit", () => {
	const { seed: _seed, credit: _credit, ...bare } = manifest;
	const parsed = parseVoicePack([json(bare), recording()]);
	expect(parsed.problem).toBeUndefined();
});

it.each([
	["no voice.json", [recording()], "no-manifest"],
	[
		"a voice.json that is not JSON",
		[{ name: "voice.json", bytes: new TextEncoder().encode("{") }, recording()],
		"unreadable",
	],
	["a JSON list", [{ name: "voice.json", bytes: new TextEncoder().encode("[]") }, recording()], "unsupported"],
	["a newer version", [json({ ...manifest, version: 2 }), recording()], "unsupported"],
	["an unknown kind", [json({ ...manifest, kind: "other" }), recording()], "unsupported"],
	["no name", [json({ ...manifest, name: "" }), recording()], "incomplete"],
	["a bad language", [json({ ...manifest, language: "english" }), recording()], "incomplete"],
	["no licence", [json({ ...manifest, license: undefined }), recording()], "incomplete"],
	["a negative seed", [json({ ...manifest, seed: -1 }), recording()], "incomplete"],
	["a fractional seed", [json({ ...manifest, seed: 1.5 }), recording()], "incomplete"],
	["a recording that was not picked", [json(manifest)], "no-reference"],
	[
		"a recording that is not audio",
		[json({ ...manifest, reference: "ultron.exe" }), recording("ultron.exe")],
		"bad-reference",
	],
	["a recording over 20 MB", [json(manifest), recording("ultron.wav", 20_000_001)], "bad-reference"],
] as const)("refuses a pack with %s", (_name, files, problem) => {
	expect(parseVoicePack(files as unknown as PackFile[]).problem).toBe(problem);
});

const effect = {
	eq: [{ type: "peaking", hz: 900, db: 3, q: 0.9 }],
	ring: { delayMs: 2, mix: 0.3 },
	drive: 0.1,
	levelDb: -2,
};

it("reads the effect a pack asks for", () => {
	const parsed = parseVoicePack([json({ ...manifest, effect }), recording()]);
	expect(parsed.problem).toBeUndefined();
	expect(parsed.problem ? null : parsed.voice.effect).toEqual(effect);
});

it("leaves the effect out when the pack has none", () => {
	const parsed = parseVoicePack([json(manifest), recording()]);
	expect(parsed.problem ? null : parsed.voice.effect).toBeUndefined();
});

it.each([
	["an effect that is not an object", "loud"],
	["too many bands", { eq: Array.from({ length: 9 }, () => effect.eq[0]) }],
	["an unknown band type", { eq: [{ type: "notch", hz: 900, db: 3 }] }],
	["a band above 20 kHz", { eq: [{ type: "peaking", hz: 30_000, db: 3 }] }],
	["a boost of 40 dB", { eq: [{ type: "peaking", hz: 900, db: 40 }] }],
	["a ring delay of 0 ms", { ring: { delayMs: 0, mix: 0.3 } }],
	["a ring mix above 1", { ring: { delayMs: 2, mix: 2 } }],
	["a drive above 1", { drive: 2 }],
	["a level of +20 dB", { levelDb: 20 }],
])("refuses an effect with %s", (_name, bad) => {
	expect(parseVoicePack([json({ ...manifest, effect: bad }), recording()]).problem).toBe("incomplete");
});

const trainedManifest = {
	version: 1,
	kind: "trained",
	name: "Ultron",
	language: "en-US",
	license: "personal use",
	model: "model.onnx",
	tokens: "tokens.txt",
	dataDir: "espeak-ng-data",
	sampleRate: 22_050,
};
const trainedFiles = (): PackFile[] => [
	recording("model.onnx", 10),
	recording("tokens.txt", 2),
	recording("espeak-ng-data/phondata", 4),
	recording("espeak-ng-data/en_dict", 4),
];

it("reads a trained pack into a voice and its model files", () => {
	const parsed = parseVoicePack([json(trainedManifest), ...trainedFiles(), recording("notes.txt")]);
	expect(parsed).toMatchObject({ voice: { name: "Ultron", language: "en-US" } });
	if (!("trained" in parsed)) throw new Error("expected a trained pack");
	expect(parsed.trained).toMatchObject({
		model: "model.onnx",
		tokens: "tokens.txt",
		dataDir: "espeak-ng-data",
		sampleRate: 22_050,
	});
	expect(parsed.trained.files.map((file) => file.name)).toEqual([
		"model.onnx",
		"tokens.txt",
		"espeak-ng-data/phondata",
		"espeak-ng-data/en_dict",
	]);
});

it.each([
	["no sample rate", { sampleRate: undefined }, trainedFiles(), "incomplete"],
	["a model that is not .onnx", { model: "model.pth" }, trainedFiles(), "incomplete"],
	["a path that climbs out", { dataDir: "../data" }, trainedFiles(), "incomplete"],
	["a missing model file", {}, trainedFiles().slice(1), "bad-model"],
	["no pronunciation files", {}, trainedFiles().slice(0, 2), "bad-model"],
	["a script among the pronunciation files", {}, [...trainedFiles(), recording("espeak-ng-data/run.py")], "bad-model"],
	["a model over 250 MB", {}, [recording("model.onnx", 250_000_001), ...trainedFiles().slice(1)], "bad-model"],
] as const)("refuses a trained pack with %s", (_name, change, files, problem) => {
	const parsed = parseVoicePack([json({ ...trainedManifest, ...change }), ...(files as unknown as PackFile[])]);
	expect(parsed.problem).toBe(problem);
});
