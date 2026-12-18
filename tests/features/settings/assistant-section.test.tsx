// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const tts = vi.hoisted(() => ({
	DEFAULT_VOICE_ID: "lessac",
	VOICES: [
		{ id: "lessac", name: "Lessac", language: "en-US", sizeBytes: 67_230_653 },
		{ id: "alba", name: "Alba", language: "en-GB", sizeBytes: 67_212_349 },
	],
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

import {
	chooseVoice,
	deleteVoice,
	spokenReplies,
	turnOffSpokenReplies,
} from "@/features/agents/lib/assistant/say/spoken-replies";
import { AssistantSection } from "@/features/settings/components/AssistantSection";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";

const text = (key: string, values?: Record<string, unknown>) => i18n.t(key, values);
const row = (name: string) => within(screen.getByText(name).closest("li")!);
const toggle = () => screen.getByRole("switch") as HTMLButtonElement;

beforeEach(() => {
	tts.installedVoices.mockResolvedValue([]);
});

afterEach(async () => {
	cleanup();
	turnOffSpokenReplies();
	chooseVoice("lessac");
	vi.clearAllMocks();
	tts.installedVoices.mockResolvedValue([]);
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
