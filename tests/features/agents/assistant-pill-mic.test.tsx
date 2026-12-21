// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AssistantPill } from "@/features/agents/components/assistant/AssistantPill";
import { showMicLevel } from "@/features/agents/components/assistant/MicLevel";
import { assistantSayTool, dismissSay } from "@/features/agents/lib/assistant/say/assistant-say";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";

vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/platform/assistant-notify", () => ({ notifyWhenAway: async () => {} }));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => ({ sendWorkerInput: async () => true }));
vi.mock("@/platform/speech", () => ({ createVoiceRecorder: vi.fn() }));
vi.mock("@/features/agents/hooks/use-monitor-panels", () => ({
	useMonitorPanels: () => ({ panels: [], start: vi.fn(async () => null), promote: vi.fn(async () => null) }),
}));

const { Agents } = translation;
const text = (key: string) => i18n.t(key);
const recorder = { start: vi.fn(async () => {}), stop: vi.fn(), cancel: vi.fn(async () => {}) };
const ptyWrite = vi.fn();

beforeEach(() => {
	vi.stubGlobal("lazify", { listAgents: vi.fn(async () => []), ptyWrite });
	localStorage.clear();
	Object.assign(globalThis, { innerWidth: 1000, innerHeight: 800 });
	vi.mocked(createVoiceRecorder).mockReturnValue(recorder as never);
});

afterEach(() => {
	cleanup();
	clearLeaders();
	dismissSay();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

function renderLive() {
	const leader = reserveLeader("k", "claude", true).bind("run", "/p");
	render(
		<MemoryRouter>
			<AssistantPill />
		</MemoryRouter>,
	);
	return leader;
}
const orb = () => screen.getByRole("button", { name: text(Agents.AssistantMove) });
const mic = () => screen.getByRole("button", { name: text(Agents.AssistantMicOff) });
const bars = () => orb().querySelectorAll(".mic-level-bar");
const hear = (level: number | null) =>
	act(() => vi.mocked(createVoiceRecorder).mock.calls.at(-1)?.[0]?.onLevel?.(level));
const toggleMic = () => act(async () => void fireEvent.click(mic()));

it("maps silence near flat and speech clearly larger", () => {
	const meter = document.createElement("span");
	const shown = (level: number) => {
		showMicLevel(meter, level);
		return Number(meter.style.getPropertyValue("--level"));
	};
	expect(shown(0.004)).toBe(0);
	expect(shown(0.05)).toBeGreaterThan(0.5);
	expect(shown(0.05)).toBeLessThan(shown(0.09));
	expect(shown(0.5)).toBe(1);
});

it("shows bars that follow the microphone level while listening, without pulsing", async () => {
	renderLive();
	expect(bars()).toHaveLength(0);
	await toggleMic();
	expect(bars()).toHaveLength(5);
	expect(orb().className).not.toContain("animate-pulse");
	const meter = bars()[0].parentElement as HTMLElement;
	hear(0.002);
	expect(meter.style.getPropertyValue("--level")).toBe("0.000");
	hear(0.08);
	expect(Number(meter.style.getPropertyValue("--level"))).toBeGreaterThan(0.8);
	hear(0.002);
	expect(meter.style.getPropertyValue("--level")).toBe("0.000");
});

it("says so instead of showing bars when no sound reaches the microphone, and recovers", async () => {
	renderLive();
	await toggleMic();
	hear(null);
	expect(bars()).toHaveLength(0);
	expect(screen.getByRole("alert").textContent).toBe(text(Agents.AssistantMicSilent));
	hear(0.05);
	expect(bars()).toHaveLength(5);
	expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps listening bars up while a caption is shown and the microphone is open", async () => {
	const leader = renderLive();
	await toggleMic();
	await act(async () => {
		await assistantSayTool.run({ text: "Which tab?", kind: "question" }, { leader } as SwarmHost);
	});
	expect(bars()).toHaveLength(5);
	expect(orb().className).not.toContain("ring-success");
});

it("keeps one accessible name on the mic button, with the pressed state saying whether it is muted", async () => {
	renderLive();
	expect(mic().getAttribute("aria-pressed")).toBe("true");
	expect(mic().getAttribute("aria-label")).toBe(text(Agents.AssistantMicOff));
	await toggleMic();
	expect(mic().getAttribute("aria-pressed")).toBe("false");
	expect(mic().getAttribute("aria-label")).toBe(text(Agents.AssistantMicOff));
	expect(mic().hasAttribute("title")).toBe(false);
});

it("muting leaves the assistant working and its caption up, and unmuting listens again in one press", async () => {
	const leader = renderLive();
	const field = screen.getByRole("textbox");
	fireEvent.change(field, { target: { value: "build it" } });
	await act(async () => void fireEvent.submit(field.closest("form")!));
	await toggleMic();
	expect(recorder.start).toHaveBeenCalledTimes(1);
	expect(mic().getAttribute("aria-pressed")).toBe("false");

	await toggleMic();
	expect(mic().getAttribute("aria-pressed")).toBe("true");
	expect(recorder.cancel).toHaveBeenCalled();
	expect(bars()).toHaveLength(0);
	expect(screen.getByRole("status").textContent).toBe(text(Agents.AssistantWorking));
	expect(orb().className).toContain("ring-accent");
	expect(ptyWrite).not.toHaveBeenCalled();

	await act(async () => {
		await assistantSayTool.run({ text: "Done." }, { leader } as SwarmHost);
	});
	expect(screen.getByText("Done.")).toBeTruthy();

	await toggleMic();
	expect(recorder.start).toHaveBeenCalledTimes(2);
});

it("stops the assistant's work from More options, not from the microphone button", async () => {
	renderLive();
	const more = screen.getByRole("button", { name: text(Agents.AssistantMore) });
	fireEvent.click(more);
	expect(screen.queryByText(text(Agents.AssistantStopWork))).toBeNull();
	fireEvent.keyDown(document, { key: "Escape" });

	const field = screen.getByRole("textbox");
	fireEvent.change(field, { target: { value: "build it" } });
	await act(async () => void fireEvent.submit(field.closest("form")!));
	fireEvent.click(more);
	fireEvent.click(screen.getByText(text(Agents.AssistantStopWork)));
	expect(ptyWrite).toHaveBeenCalledWith("run", "\x1b");
	expect(screen.queryByText(text(Agents.AssistantWorking))).toBeNull();
});
