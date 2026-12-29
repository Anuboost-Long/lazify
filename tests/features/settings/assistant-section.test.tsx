// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const baseVoices = vi.hoisted(
	(): { id: string; name: string; language: string; sizeBytes: number; credit?: string }[] => [
		{ id: "lessac", name: "Lessac", language: "en-US", sizeBytes: 67_230_653 },
		{ id: "alba", name: "Alba", language: "en-GB", sizeBytes: 67_212_349 },
	],
);

const tts = vi.hoisted(() => ({
	DEFAULT_VOICE_ID: "lessac",
	listVoices: vi.fn(() => baseVoices),
	onVoiceFilesDropped: vi.fn(
		(_callback: (files: { name: string; bytes: Uint8Array }[] | null) => void) => () => undefined,
	),
	onVoiceFilesDragging: vi.fn((_callback: (dragging: boolean) => void) => () => undefined),
	pickVoiceFiles: vi.fn(async (): Promise<{ name: string; bytes: Uint8Array }[]> => []),
	pickVoiceFolder: vi.fn(
		async (): Promise<{ files: { name: string; bytes: Uint8Array }[]; folderId: string } | null> => null,
	),
	importTrainedVoice: vi.fn(async (_voice: unknown, _trained: unknown, _folderId: string) => "ultron-2"),
	releaseVoiceFolder: vi.fn(async (_folderId: string) => undefined),
	importVoice: vi.fn(async (_voice: unknown, _reference: unknown) => "ultron-1"),
	installedVoices: vi.fn(async (): Promise<string[]> => []),
	installVoice: vi.fn(async (_voiceId: string, _onProgress: (fraction: number) => void) => undefined),
	loadVoice: vi.fn(async (_voiceId: string) => undefined),
	removeVoice: vi.fn(async (_voiceId: string) => undefined),
	cancelVoiceInstall: vi.fn(async (_voiceId: string) => undefined),
	synthesizeSpeech: vi.fn(async () => new Uint8Array([1])),
	voiceInstallFailure: (error: unknown) => {
		const { message } = error as Error;
		if (message === "CANCELLED") return null;
		return message === "INTEGRITY_FAILED" ? ("changed" as const) : ("download" as const);
	},
}));
vi.mock("@/platform/tts", () => tts);
vi.mock("@/shared/lib/agents/accounts-store", () => ({
	listAgentAccounts: async () => ({
		accounts: [
			{ id: "work", label: "Work" },
			{ id: "codex-only", label: "Codex only" },
		],
		activeId: "default",
	}),
}));

import { assistantSettings, updateAssistantSettings } from "@/features/agents/lib/assistant/assistant-settings";
import {
	chooseVoice,
	deleteVoice,
	spokenReplies,
	turnOffSpokenReplies,
} from "@/features/agents/lib/assistant/say/spoken-replies";
import { AssistantSection } from "@/features/settings/components/AssistantSection";
import i18n, { changeLanguage } from "@/i18n/i18n";
import { translation } from "@/i18n/translation";

const text = (key: string, values?: Record<string, unknown>) => i18n.t(key, values);
const row = (name: string) => within(screen.getByText(name).closest("li")!);
const toggle = () => screen.getAllByRole("switch")[0] as HTMLButtonElement;

beforeEach(() => {
	vi.stubGlobal("lazify", {
		listAccountDetails: async () => [
			{ agentId: "claude", accountId: "work", email: "w@example.com" },
			{ agentId: "codex", accountId: "work", email: "w@example.com" },
			{ agentId: "codex", accountId: "codex-only", email: "c@example.com" },
			{ agentId: "claude", accountId: "codex-only", email: null },
		],
	});
	tts.installedVoices.mockResolvedValue([]);
});

afterEach(async () => {
	cleanup();
	vi.unstubAllGlobals();
	turnOffSpokenReplies();
	chooseVoice("lessac");
	vi.clearAllMocks();
	tts.installedVoices.mockResolvedValue([]);
	tts.listVoices.mockReturnValue(baseVoices);
	await deleteVoice("lessac");
	await deleteVoice("alba");
});

it("lists each voice with its language and size, and keeps spoken replies off until one is downloaded", async () => {
	render(<AssistantSection />);
	expect(row("Lessac").getByText(/67 MB/)).toBeTruthy();
	expect(row("Alba").getByText(/British English/)).toBeTruthy();
	expect(toggle().disabled).toBe(true);
	expect(screen.getByText(text(translation.Settings.SpokenRepliesNeedVoice))).toBeTruthy();
});

it("downloads one voice with its progress, then lets spoken replies be turned on with it", async () => {
	let finish = () => {};
	tts.installVoice.mockImplementationOnce(async (_voiceId, onProgress) => {
		onProgress(0.4);
		await new Promise<void>((resolve) => (finish = resolve));
	});
	render(<AssistantSection />);
	fireEvent.click(row("Alba").getByText(text(translation.Settings.VoiceDownload)));
	expect(await row("Alba").findByText(text(translation.Settings.VoiceDownloading, { percent: 40 }))).toBeTruthy();
	expect(row("Lessac").getByText(text(translation.Settings.VoiceDownload))).toBeTruthy();

	tts.installedVoices.mockResolvedValue(["alba"]);
	finish();
	expect(await row("Alba").findByText(text(translation.Settings.VoiceInUse))).toBeTruthy();
	expect(toggle().disabled).toBe(false);

	fireEvent.click(toggle());
	await waitFor(() => expect(spokenReplies().enabled).toBe(true));
	expect(tts.loadVoice).toHaveBeenCalledWith("alba");
});

it("cancels a download from its row", async () => {
	tts.installVoice.mockImplementationOnce(() => new Promise(() => {}));
	render(<AssistantSection />);
	fireEvent.click(row("Lessac").getByText(text(translation.Settings.VoiceDownload)));
	fireEvent.click(await row("Lessac").findByText(text(translation.GlobalTerm.Cancel)));
	expect(tts.cancelVoiceInstall).toHaveBeenCalledWith("lessac");
});

it("says on the voice's own row why its download failed", async () => {
	tts.installVoice.mockRejectedValueOnce(new Error("INTEGRITY_FAILED"));
	render(<AssistantSection />);
	fireEvent.click(row("Alba").getByText(text(translation.Settings.VoiceDownload)));
	expect(await row("Alba").findByText(text(translation.Settings.VoiceChanged))).toBeTruthy();
	expect(row("Alba").getByText(text(translation.Settings.VoiceDownload))).toBeTruthy();
	expect(row("Lessac").queryByRole("alert")).toBeNull();
});

it("switches between downloaded voices and removes one", async () => {
	tts.installedVoices.mockResolvedValue(["lessac", "alba"]);
	render(<AssistantSection />);
	fireEvent.click(await row("Alba").findByText(text(translation.Settings.VoiceUse)));
	expect(row("Alba").getByText(text(translation.Settings.VoiceInUse))).toBeTruthy();
	expect(spokenReplies().voiceId).toBe("alba");

	tts.installedVoices.mockResolvedValue(["alba"]);
	fireEvent.click(row("Lessac").getByText(text(translation.Settings.VoiceRemove)));
	expect(await row("Lessac").findByText(text(translation.Settings.VoiceDownload))).toBeTruthy();
	expect(tts.removeVoice).toHaveBeenCalledWith("lessac");
});

const bytes = (text: string) => new TextEncoder().encode(text);
const clonePack = {
	version: 1,
	kind: "clone",
	name: "Ultron",
	language: "en-US",
	license: "personal use",
	credit: "Voice engine: Pocket TTS, CC-BY-4.0",
	seed: 3,
	reference: "ultron.wav",
};

it("imports a picked voice pack and lists the voice with its credit", async () => {
	const imported = {
		id: "ultron-1",
		name: "Ultron",
		language: "en-US",
		sizeBytes: 98_337_865,
		credit: clonePack.credit,
	};
	tts.pickVoiceFiles.mockResolvedValueOnce([
		{ name: "voice.json", bytes: bytes(JSON.stringify(clonePack)) },
		{ name: "ultron.wav", bytes: new Uint8Array([1, 2, 3]) },
	]);
	tts.importVoice.mockImplementationOnce(async () => {
		tts.listVoices.mockReturnValue([
			{ id: "lessac", name: "Lessac", language: "en-US", sizeBytes: 67_230_653 },
			imported,
		] as ReturnType<typeof tts.listVoices>);
		return imported.id;
	});
	render(<AssistantSection />);
	fireEvent.click(screen.getAllByText(text(translation.Settings.VoiceImport))[0]);
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFiles)));
	expect(await screen.findByText(clonePack.credit)).toBeTruthy();
	expect(tts.importVoice).toHaveBeenCalledWith(
		{ name: "Ultron", language: "en-US", seed: 3, credit: clonePack.credit },
		{ bytes: new Uint8Array([1, 2, 3]), extension: "wav" },
	);
});

it("says what to fix when the picked files are not a voice pack, and keeps nothing", async () => {
	tts.pickVoiceFiles.mockResolvedValueOnce([{ name: "ultron.wav", bytes: new Uint8Array([1]) }]);
	render(<AssistantSection />);
	fireEvent.click(screen.getAllByText(text(translation.Settings.VoiceImport))[0]);
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFiles)));
	expect(await screen.findByText(text(translation.Settings.VoicePackNoManifest))).toBeTruthy();
	expect(tts.importVoice).not.toHaveBeenCalled();
});

const trainedPack = {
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

const trainedFiles = () => [
	{ name: "voice.json", bytes: bytes(JSON.stringify(trainedPack)) },
	{ name: "model.onnx", bytes: new Uint8Array([1]) },
	{ name: "tokens.txt", bytes: new Uint8Array([1]) },
	{ name: "espeak-ng-data/phondata", bytes: new Uint8Array([1]) },
];

it("installs a trained voice from a chosen folder and lets go of the folder", async () => {
	tts.pickVoiceFolder.mockResolvedValueOnce({ files: trainedFiles(), folderId: "g9" });
	render(<AssistantSection />);
	fireEvent.click(screen.getAllByText(text(translation.Settings.VoiceImport))[0]);
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFolder)));
	await waitFor(() => expect(tts.importTrainedVoice).toHaveBeenCalledTimes(1));
	expect(tts.importTrainedVoice.mock.calls[0][0]).toMatchObject({ name: "Ultron", language: "en-US" });
	expect(tts.importTrainedVoice.mock.calls[0][2]).toBe("g9");
	await waitFor(() => expect(tts.releaseVoiceFolder).toHaveBeenCalledWith("g9"));
	expect(tts.importVoice).not.toHaveBeenCalled();
});

it("says a trained voice has to come as a folder when only files were picked", async () => {
	tts.pickVoiceFiles.mockResolvedValueOnce(trainedFiles());
	render(<AssistantSection />);
	fireEvent.click(screen.getAllByText(text(translation.Settings.VoiceImport))[0]);
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFiles)));
	expect(await screen.findByText(text(translation.Settings.VoicePackTrainedNeedsFolder))).toBeTruthy();
	expect(tts.importTrainedVoice).not.toHaveBeenCalled();
});

it("lets go of the folder even when the install fails", async () => {
	tts.importTrainedVoice.mockRejectedValueOnce(new Error("INTEGRITY_FAILED"));
	tts.pickVoiceFolder.mockResolvedValueOnce({ files: trainedFiles(), folderId: "g9" });
	render(<AssistantSection />);
	fireEvent.click(screen.getAllByText(text(translation.Settings.VoiceImport))[0]);
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFolder)));
	expect(await screen.findByText(text(translation.Settings.VoicePackFailed))).toBeTruthy();
	expect(tts.releaseVoiceFolder).toHaveBeenCalledWith("g9");
});

it("imports a voice pack dropped on the window, with a drop area that reacts while files are dragged over it", async () => {
	render(<AssistantSection />);
	await waitFor(() => expect(tts.onVoiceFilesDragging).toHaveBeenCalled());
	const dragging = tts.onVoiceFilesDragging.mock.calls[0][0];
	expect(screen.getByText(text(translation.Settings.VoiceDropHint))).toBeTruthy();
	act(() => dragging(true));
	expect(screen.getByText(text(translation.Settings.VoiceDropRelease))).toBeTruthy();
	act(() => dragging(false));
	expect(screen.queryByText(text(translation.Settings.VoiceDropRelease))).toBeNull();

	const dropped = tts.onVoiceFilesDropped.mock.calls[0][0];
	await act(async () =>
		dropped([
			{ name: "voice.json", bytes: bytes(JSON.stringify(clonePack)) },
			{ name: "ultron.wav", bytes: new Uint8Array([1, 2, 3]) },
		]),
	);
	await waitFor(() => expect(tts.importVoice).toHaveBeenCalledTimes(1));
});

it("says the voice couldn't be imported when a dropped file can't be read", async () => {
	render(<AssistantSection />);
	const dropped = tts.onVoiceFilesDropped.mock.calls[0][0];
	await act(async () => dropped(null));
	expect(await screen.findByText(text(translation.Settings.VoicePackFailed))).toBeTruthy();
});

it("keeps the import window open when the file picker is cancelled", async () => {
	render(<AssistantSection />);
	fireEvent.click(screen.getAllByText(text(translation.Settings.VoiceImport))[0]);
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFiles)));
	await waitFor(() => expect(tts.pickVoiceFiles).toHaveBeenCalled());
	expect(tts.importVoice).not.toHaveBeenCalled();
	expect(screen.getByText(text(translation.Settings.VoiceChooseFiles))).toBeTruthy();
});

it("saves the speech speed, volume and text replies as they are changed", () => {
	render(<AssistantSection />);
	const speed = screen.getByRole("slider", { name: text(translation.Settings.SpeechSpeed) });
	fireEvent.change(speed, { target: { value: "1.5" } });
	expect(assistantSettings().speed).toBe(1.5);
	expect(screen.getByText("1.5×")).toBeTruthy();

	fireEvent.change(screen.getByRole("slider", { name: text(translation.Settings.SpeechVolume) }), {
		target: { value: "0.4" },
	});
	expect(assistantSettings().volume).toBe(0.4);
	expect(screen.getByText("40%")).toBeTruthy();

	fireEvent.click(screen.getAllByRole("switch")[1]);
	expect(assistantSettings().textReplies).toBe(false);
	updateAssistantSettings({ speed: 1, volume: 1, textReplies: true });
});

it("saves the model and the account the assistant runs under", async () => {
	render(<AssistantSection />);
	fireEvent.click(screen.getByText("Sonnet"));
	expect(assistantSettings().model).toBe("sonnet");
	fireEvent.click(screen.getByText(text(translation.Settings.AssistantDefault)));
	expect(assistantSettings().model).toBe("");

	fireEvent.click(await screen.findByText("Work"));
	expect(assistantSettings().accountId).toBe("work");
	fireEvent.click(screen.getByText(text(translation.Settings.AssistantActiveAccount)));
	expect(assistantSettings().accountId).toBe("");
});

it("lists the models and the signed-in accounts of the agent that was chosen", async () => {
	render(<AssistantSection />);
	expect(screen.queryByText("Haiku")).not.toBeNull();
	expect(screen.queryByText("gpt-6.3-astra")).toBeNull();
	await screen.findByText("Work");
	expect(screen.queryByText("Codex only")).toBeNull();

	fireEvent.click(screen.getByText("Codex"));
	expect(assistantSettings().agent).toBe("codex");
	expect(screen.queryByText("Haiku")).toBeNull();
	fireEvent.click(screen.getByText("gpt-6.3-astra"));
	expect(assistantSettings().model).toBe("gpt-6.3-astra");
	fireEvent.click(await screen.findByText("Codex only"));
	expect(assistantSettings().accountId).toBe("codex-only");

	fireEvent.click(screen.getByText("Claude"));
	expect(assistantSettings()).toMatchObject({ agent: "claude", model: "", accountId: "" });
	updateAssistantSettings({ agent: "" });
});

it("keeps the assistant's account when the agent is switched before the sign-ins were read", async () => {
	updateAssistantSettings({ agent: "claude", accountId: "work" });
	render(<AssistantSection />);
	fireEvent.click(screen.getByText("Codex"));
	expect(assistantSettings()).toMatchObject({ agent: "codex", accountId: "work" });
	await screen.findByText("Work");
	updateAssistantSettings({ agent: "", accountId: "" });
});

it("shows the account the assistant will start under, even when it is signed out", async () => {
	updateAssistantSettings({ agent: "claude", accountId: "codex-only" });
	render(<AssistantSection />);
	expect((await screen.findByText("Codex only")).getAttribute("aria-pressed")).toBe("true");
	updateAssistantSettings({ agent: "", accountId: "" });
});

it("still opens when a saved voice has no usable language", () => {
	tts.listVoices.mockReturnValue([{ id: "old", name: "Old", language: "en_GB!", sizeBytes: 1 }]);
	render(<AssistantSection />);
	expect(row("Old").getByText(/en_GB!/)).toBeTruthy();
});

it("names a voice's language in the language Lazify is shown in", async () => {
	await changeLanguage("cn");
	try {
		render(<AssistantSection />);
		expect(row("Alba").getByText(/英国英语|英式英语/)).toBeTruthy();
	} finally {
		cleanup();
		await changeLanguage("en");
	}
});

it("doesn't start a second import while one is running", async () => {
	let finish = () => {};
	tts.pickVoiceFiles.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve([]))));
	render(<AssistantSection />);
	fireEvent.click(screen.getAllByText(text(translation.Settings.VoiceImport))[0]);
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFiles)));
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFiles)));
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFolder)));
	expect(tts.pickVoiceFiles).toHaveBeenCalledTimes(1);
	expect(tts.pickVoiceFolder).not.toHaveBeenCalled();

	await act(async () => finish());
	fireEvent.click(screen.getByText(text(translation.Settings.VoiceChooseFiles)));
	await waitFor(() => expect(tts.pickVoiceFiles).toHaveBeenCalledTimes(2));
});
