import { beforeEach, expect, it, vi } from "vitest";

const desktop = vi.hoisted(() => ({
	files: { write: vi.fn(), delete: vi.fn(), pick: vi.fn() },
	folders: { onDrop: vi.fn(), onDrag: vi.fn(), readBytes: vi.fn(), revoke: vi.fn(), list: vi.fn(), pick: vi.fn() },
	tts: { stream: vi.fn(), synthesize: vi.fn() },
	models: { list: vi.fn(), remove: vi.fn(), install: vi.fn() },
}));
vi.mock("@chain/sdk", () => ({ desktop }));

import {
	DEFAULT_VOICE_ID,
	importTrainedVoice,
	importVoice,
	installedVoices,
	installVoice,
	isKnownVoice,
	listVoices,
	onVoiceFilesDragging,
	onVoiceFilesDropped,
	pickVoiceFolder,
	releaseVoiceFolder,
	removeVoice,
	streamSpeech,
	voiceInstallFailure,
} from "@/platform/tts";

const store = new Map<string, string>();

beforeEach(() => {
	store.clear();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => void store.set(key, value),
	});
	vi.clearAllMocks();
	desktop.files.write.mockResolvedValue("files/reference-1.wav");
});

it("tells a cancelled download, a changed file and a failed download apart", () => {
	expect(voiceInstallFailure({ code: "CANCELLED" })).toBeNull();
	expect(voiceInstallFailure({ code: "INTEGRITY_FAILED" })).toBe("changed");
	expect(voiceInstallFailure({ code: "UNAVAILABLE" })).toBe("download");
	expect(voiceInstallFailure(new Error("offline"))).toBe("download");
});

it("never counts a voice as downloaded when its install failed part-way", async () => {
	desktop.models.install.mockRejectedValue({ code: "INTEGRITY_FAILED" });
	desktop.models.list.mockResolvedValue([]);
	await expect(installVoice(DEFAULT_VOICE_ID, () => {})).rejects.toMatchObject({ code: "INTEGRITY_FAILED" });
	expect(await installedVoices()).toEqual([]);
});

it("lists a voice as downloaded only once the model store reports it installed", async () => {
	desktop.models.list.mockResolvedValue([{ id: "kokoro-en" }]);
	expect(await installedVoices()).toContain(DEFAULT_VOICE_ID);
	desktop.models.list.mockResolvedValue([{ id: "something-else" }]);
	expect(await installedVoices()).not.toContain(DEFAULT_VOICE_ID);
});

it("gives every voice an id the model store accepts", async () => {
	await importVoice({ name: "Ultron Mk. 2!", language: "en-US" }, { bytes: new Uint8Array([1]), extension: "wav" });
	const voices = listVoices();
	expect(voices.map((voice) => voice.id)).toContain(DEFAULT_VOICE_ID);
	for (const voice of voices) expect(voice.id).toMatch(/^[a-z0-9-]{1,64}$/);
});

it("speaks a stock voice with its speaker number", async () => {
	await streamSpeech("Hello.", DEFAULT_VOICE_ID);
	expect(desktop.tts.stream).toHaveBeenCalledWith(
		"Hello.",
		expect.objectContaining({ modelId: "kokoro-en", voice: 9 }),
	);
});

it("passes a speed other than normal to the engine, and sends none at normal speed", async () => {
	await streamSpeech("Hello.", DEFAULT_VOICE_ID, 1.5);
	expect(desktop.tts.stream.mock.calls[0][1]).toMatchObject({ speed: 1.5 });
	await streamSpeech("Hello.", DEFAULT_VOICE_ID, 1);
	expect(desktop.tts.stream.mock.calls[1][1]).not.toHaveProperty("speed");
});

it("speaks an imported voice from its stored recording, with its seed and no voice number", async () => {
	const id = await importVoice(
		{ name: "Ultron", language: "en-US", seed: 3, credit: "Pocket TTS, CC-BY-4.0" },
		{ bytes: new Uint8Array([1]), extension: "wav" },
	);
	expect(desktop.files.write).toHaveBeenCalledWith(new Uint8Array([1]), { extension: "wav" });
	expect(isKnownVoice(id)).toBe(true);
	expect(listVoices().find((voice) => voice.id === id)).toMatchObject({
		name: "Ultron",
		credit: "Pocket TTS, CC-BY-4.0",
	});

	await streamSpeech("Hello.", id);
	const options = desktop.tts.stream.mock.calls[0][1];
	expect(options).toMatchObject({
		modelId: "pocket-tts-int8",
		reference: { file: "files/reference-1.wav" },
		seed: 3,
	});
	expect(options).not.toHaveProperty("voice");
});

it("leaves the seed out when the pack has none", async () => {
	const id = await importVoice({ name: "Plain", language: "en-GB" }, { bytes: new Uint8Array([1]), extension: "mp3" });
	await streamSpeech("Hello.", id);
	expect(desktop.tts.stream.mock.calls[0][1]).not.toHaveProperty("seed");
});

it("counts an imported voice as installed only once the shared engine is", async () => {
	const id = await importVoice({ name: "Ultron", language: "en-US" }, { bytes: new Uint8Array([1]), extension: "wav" });
	desktop.models.list.mockResolvedValue([]);
	expect(await installedVoices()).toEqual([]);
	desktop.models.list.mockResolvedValue([{ id: "pocket-tts-int8" }]);
	expect(await installedVoices()).toEqual([id]);
});

it("removes an imported voice and its recording but keeps the shared engine", async () => {
	const id = await importVoice({ name: "Ultron", language: "en-US" }, { bytes: new Uint8Array([1]), extension: "wav" });
	await removeVoice(id);
	expect(desktop.files.delete).toHaveBeenCalledWith("files/reference-1.wav");
	expect(desktop.models.remove).not.toHaveBeenCalled();
	expect(isKnownVoice(id)).toBe(false);
});

it("reads dropped files by name, hands them over and forgets the grants", async () => {
	desktop.folders.readBytes.mockImplementation(async (path: string) => new TextEncoder().encode(path));
	desktop.folders.revoke.mockResolvedValue(undefined);
	const callback = vi.fn();
	onVoiceFilesDropped(callback);
	const handler = desktop.folders.onDrop.mock.calls[0][0];
	await handler([
		{ id: "g1", path: "/Users/me/Pack/voice.json", kind: "file" },
		{ id: "g2", path: "/Users/me/Pack/ultron.wav", kind: "file" },
	]);
	expect(callback).toHaveBeenCalledWith([
		{ name: "voice.json", bytes: new TextEncoder().encode("/Users/me/Pack/voice.json") },
		{ name: "ultron.wav", bytes: new TextEncoder().encode("/Users/me/Pack/ultron.wav") },
	]);
	expect(desktop.folders.revoke.mock.calls.map(([id]) => id)).toEqual(["g1", "g2"]);
});

const folderEntries = [
	{ path: "/Users/me/Pack", name: "Pack", kind: "folder" },
	{ path: "/Users/me/Pack/voice.json", name: "voice.json", kind: "file" },
	{ path: "/Users/me/Pack/espeak-ng-data", name: "espeak-ng-data", kind: "folder" },
	{ path: "/Users/me/Pack/espeak-ng-data/phondata", name: "phondata", kind: "file" },
];

it("reads a dropped folder with every file named by its path inside the folder and keeps its grant for the install", async () => {
	desktop.folders.list.mockResolvedValue(folderEntries);
	desktop.folders.readBytes.mockImplementation(async (path: string) => new TextEncoder().encode(path));
	desktop.folders.revoke.mockResolvedValue(undefined);
	const callback = vi.fn();
	onVoiceFilesDropped(callback);
	await desktop.folders.onDrop.mock.calls[0][0]([{ id: "g1", path: "/Users/me/Pack", kind: "folder" }]);
	expect(desktop.folders.list).toHaveBeenCalledWith("/Users/me/Pack", { recursive: true });
	expect(callback.mock.calls[0][0].map((file: { name: string }) => file.name)).toEqual([
		"voice.json",
		"espeak-ng-data/phondata",
	]);
	expect(callback.mock.calls[0][1]).toBe("g1");
	expect(desktop.folders.revoke).not.toHaveBeenCalled();
});

it("forgets every other dropped item when a folder is dropped with them", async () => {
	desktop.folders.list.mockResolvedValue(folderEntries);
	desktop.folders.readBytes.mockResolvedValue(new Uint8Array([1]));
	desktop.folders.revoke.mockResolvedValue(undefined);
	onVoiceFilesDropped(vi.fn());
	await desktop.folders.onDrop.mock.calls[0][0]([
		{ id: "g0", path: "/Users/me/notes.txt", kind: "file" },
		{ id: "g1", path: "/Users/me/Pack", kind: "folder" },
	]);
	expect(desktop.folders.revoke.mock.calls.map(([id]) => id)).toEqual(["g0"]);
});

it("reports null for a dropped folder with more than 1,000 files", async () => {
	desktop.folders.list.mockResolvedValue(
		Array.from({ length: 1001 }, (_, index) => ({ path: `/Pack/${index}`, name: `${index}`, kind: "file" })),
	);
	desktop.folders.revoke.mockResolvedValue(undefined);
	const callback = vi.fn();
	onVoiceFilesDropped(callback);
	await desktop.folders.onDrop.mock.calls[0][0]([{ id: "g1", path: "/Pack", kind: "folder" }]);
	expect(callback).toHaveBeenCalledWith(null);
	expect(desktop.folders.revoke).toHaveBeenCalledWith("g1");
});

it("picks a voice folder, reads its files and keeps the grant for the install", async () => {
	desktop.folders.pick.mockResolvedValue([{ id: "g9", path: "/Users/me/Pack", kind: "folder" }]);
	desktop.folders.list.mockResolvedValue(folderEntries);
	desktop.folders.readBytes.mockResolvedValue(new Uint8Array([1]));
	desktop.folders.revoke.mockResolvedValue(undefined);
	const folder = await pickVoiceFolder();
	expect(folder?.files.map((file) => file.name)).toEqual(["voice.json", "espeak-ng-data/phondata"]);
	expect(folder?.folderId).toBe("g9");
	expect(desktop.folders.pick).toHaveBeenCalledWith({ files: false });
	expect(desktop.folders.revoke).not.toHaveBeenCalled();
	await releaseVoiceFolder("g9");
	expect(desktop.folders.revoke).toHaveBeenCalledWith("g9");
});

it("returns nothing when the folder picker is cancelled", async () => {
	desktop.folders.pick.mockResolvedValue([]);
	expect(await pickVoiceFolder()).toBeNull();
});

it("reports null when a dropped file is too large to read, and still forgets the grant", async () => {
	desktop.folders.readBytes.mockRejectedValue({ code: "TOO_LARGE" });
	desktop.folders.revoke.mockResolvedValue(undefined);
	const callback = vi.fn();
	onVoiceFilesDropped(callback);
	await desktop.folders.onDrop.mock.calls[0][0]([{ id: "g1", path: "/big.wav", kind: "file" }]);
	expect(callback).toHaveBeenCalledWith(null);
	expect(desktop.folders.revoke).toHaveBeenCalledWith("g1");
});

it("reports a drag over the window starting and ending", () => {
	const callback = vi.fn();
	onVoiceFilesDragging(callback);
	const handler = desktop.folders.onDrag.mock.calls[0][0];
	handler({ kind: "start", x: 1, y: 1, count: 2, hasFolder: false });
	handler({ kind: "move", x: 2, y: 2 });
	handler({ kind: "end", dropped: true });
	expect(callback.mock.calls).toEqual([[true], [false]]);
});

const trained = {
	model: "model.onnx",
	tokens: "tokens.txt",
	dataDir: "espeak-ng-data",
	files: [
		{ name: "model.onnx", bytes: new TextEncoder().encode("abc") },
		{ name: "tokens.txt", bytes: new Uint8Array() },
		{ name: "espeak-ng-data/phondata", bytes: new Uint8Array([1]) },
	],
};

it("installs a trained voice from the picked folder with a SHA-256 for every file, and speaks with it", async () => {
	desktop.models.install.mockResolvedValue({ id: "ultron", sizeBytes: 4, installedAt: "now" });
	const id = await importTrainedVoice({ name: "Ultron", language: "en-US" }, trained, "g9");
	expect(id).toMatch(/^ultron-[0-9a-f]{6}$/);
	expect(desktop.models.install).toHaveBeenCalledWith({
		id,
		local: {
			folderId: "g9",
			files: [
				{ path: "model.onnx", sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" },
				{ path: "tokens.txt", sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" },
				{ path: "espeak-ng-data/phondata", sha256: "4bf5122f344554c53bde2ebb8cd2b7e3d1600ad631c385a5d7cce23c7785459a" },
			],
		},
	});
	expect(listVoices().find((voice) => voice.id === id)).toMatchObject({ name: "Ultron", sizeBytes: 4 });
	desktop.models.list.mockResolvedValue([{ id }]);
	expect(await installedVoices()).toContain(id);

	await streamSpeech("Hello.", id);
	expect(desktop.tts.stream).toHaveBeenCalledWith("Hello.", {
		modelId: id,
		config: { type: "vits", model: "model.onnx", tokens: "tokens.txt", dataDir: "espeak-ng-data" },
	});
});

it("removes a trained voice with its installed model", async () => {
	desktop.models.install.mockResolvedValue({ id: "x", sizeBytes: 4, installedAt: "now" });
	const id = await importTrainedVoice({ name: "Ultron", language: "en-US" }, trained, "g9");
	await removeVoice(id);
	expect(desktop.models.remove).toHaveBeenCalledWith(id);
	expect(desktop.files.delete).not.toHaveBeenCalled();
	expect(isKnownVoice(id)).toBe(false);
});

it("keeps nothing when the install is refused", async () => {
	desktop.models.install.mockRejectedValue({ code: "INTEGRITY_FAILED" });
	await expect(importTrainedVoice({ name: "Ultron", language: "en-US" }, trained, "g9")).rejects.toBeTruthy();
	expect(listVoices().map((voice) => voice.name)).toEqual(["George"]);
});

it("skips damaged saved voices instead of losing every voice", () => {
	store.set(
		"lazify.imported-voices",
		JSON.stringify([
			null,
			"x",
			{ name: "No id" },
			{ id: "ok-1", name: "ដារា", language: "km", reference: "files/a.wav" },
		]),
	);

	expect(listVoices().map(({ id }) => id)).toEqual([DEFAULT_VOICE_ID, "ok-1"]);
	expect(isKnownVoice(DEFAULT_VOICE_ID)).toBe(true);
});
