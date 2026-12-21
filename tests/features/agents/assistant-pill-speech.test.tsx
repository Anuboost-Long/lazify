// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AssistantPill } from "@/features/agents/components/assistant/AssistantPill";
import { updateAssistantSettings } from "@/features/agents/lib/assistant/assistant-settings";
import { assistantSayTool, dismissSay } from "@/features/agents/lib/assistant/say/assistant-say";
import { turnOffSpokenReplies, turnOnSpokenReplies } from "@/features/agents/lib/assistant/say/spoken-replies";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";

vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/platform/assistant-notify", () => ({ notifyWhenAway: async () => {} }));
vi.mock("@/platform/tts", () => ({
	DEFAULT_VOICE_ID: "voice",
	listVoices: () => [{ id: "voice", sizeBytes: 350_000_000 }],
	installedVoices: async () => ["voice"],
	installVoice: async () => {},
	loadVoice: async () => {},
	removeVoice: async () => {},
	pickVoiceFiles: async () => [],
	importVoice: async () => "voice",
	cancelVoiceInstall: async () => {},
	voiceInstallFailure: () => "download",
	synthesizeSpeech: async () => new Uint8Array([1]),
}));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => ({ sendWorkerInput: async () => true }));
vi.mock("@/platform/speech", () => ({ createVoiceRecorder: vi.fn() }));
vi.mock("@/features/agents/hooks/use-monitor-panels", () => ({
	useMonitorPanels: () => ({ panels: [], start: vi.fn(async () => null), promote: vi.fn(async () => null) }),
}));

const playing: { onended: (() => void) | null; paused: boolean }[] = [];
class FakeAudio {
	onended: (() => void) | null = null;
	onerror: (() => void) | null = null;
	paused = false;
	src = "blob:voice";
	async play() {
		playing.push(this);
	}
	pause() {
		this.paused = true;
	}
}

const text = (key: string) => i18n.t(key);
const recorder = { start: vi.fn(async () => {}), stop: vi.fn(), cancel: vi.fn(async () => {}) };

beforeEach(async () => {
	vi.stubGlobal("lazify", { listAgents: vi.fn(async () => []) });
	vi.stubGlobal("Audio", FakeAudio);
	URL.createObjectURL = vi.fn(() => "blob:voice");
	URL.revokeObjectURL = vi.fn();
	Object.assign(globalThis, { innerWidth: 1000, innerHeight: 800 });
	vi.mocked(createVoiceRecorder).mockReturnValue(recorder as never);
	await turnOnSpokenReplies();
});

afterEach(() => {
	cleanup();
	clearLeaders();
	dismissSay();
	turnOffSpokenReplies();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	playing.length = 0;
});

const renderPill = () =>
	render(
		<MemoryRouter>
			<AssistantPill />
		</MemoryRouter>,
	);

it("keeps the microphone closed while a reply is spoken, then listens again", async () => {
	const leader = reserveLeader("k", "claude", true).bind("run", "/p");
	renderPill();
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: text(translation.Agents.AssistantMicOff) }));
	});
	expect(recorder.start).toHaveBeenCalledTimes(1);

	await act(async () => {
		await assistantSayTool.run({ text: "Two tasks started." }, { leader } as SwarmHost);
	});
	expect(playing).toHaveLength(1);
	expect(recorder.cancel).toHaveBeenCalled();
	expect(recorder.start).toHaveBeenCalledTimes(1);

	await act(async () => {
		playing[0].onended?.();
	});
	expect(recorder.start).toHaveBeenCalledTimes(2);
});

it("stops the spoken reply when the user turns the microphone on to talk", async () => {
	const leader = reserveLeader("k", "claude", true).bind("run", "/p");
	renderPill();
	await act(async () => {
		await assistantSayTool.run({ text: "A long answer." }, { leader } as SwarmHost);
	});
	expect(playing[0].paused).toBe(false);

	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: text(translation.Agents.AssistantMicOff) }));
	});
	expect(playing[0].paused).toBe(true);
	expect(recorder.start).toHaveBeenCalledTimes(1);
});

it("shows a reply as text, and with text replies off hides it but never a question", async () => {
	const leader = reserveLeader("k", "claude", true).bind("run", "/p");
	renderPill();
	const say = (line: string, kind?: "info" | "question") =>
		act(async () => {
			await assistantSayTool.run({ text: line, kind }, { leader } as SwarmHost);
		});

	await say("Two tasks started.");
	expect(screen.queryByText("Two tasks started.")).not.toBeNull();

	act(() => updateAssistantSettings({ textReplies: false }));
	try {
		await say("Three tasks started.");
		expect(screen.queryByText("Three tasks started.")).toBeNull();
		await say("Which one?", "question");
		expect(screen.queryByText("Which one?")).not.toBeNull();
	} finally {
		updateAssistantSettings({ textReplies: true });
	}
});
