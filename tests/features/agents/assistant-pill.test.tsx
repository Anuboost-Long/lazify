// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AssistantPill, sendToAssistant } from "@/features/agents/components/assistant/AssistantPill";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";
import { isMac } from "@/shared/lib/shortcuts";

const input = vi.hoisted(() => ({ send: vi.fn(async (..._args: unknown[]) => true) }));
vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => ({ sendWorkerInput: input.send }));
vi.mock("@/platform/speech", () => ({ createVoiceRecorder: vi.fn() }));
vi.mock("@/features/agents/hooks/use-monitor-panels", () => ({
	useMonitorPanels: () => ({ panels: [], start: vi.fn(async () => null), promote: vi.fn(async () => null) }),
}));

const { Agents } = translation;
const text = (key: string) => i18n.t(key);

beforeEach(() => {
	vi.stubGlobal("lazify", {
		listAgents: vi.fn(async () => [{ id: "claude", label: "Claude", available: true }]),
	});
	HTMLElement.prototype.setPointerCapture = () => {};
	localStorage.clear();
	Object.assign(globalThis, { innerWidth: 1000, innerHeight: 800 });
});

afterEach(() => {
	cleanup();
	clearLeaders();
	vi.unstubAllGlobals();
	input.send.mockClear();
});

const renderPill = () =>
	render(
		<MemoryRouter>
			<AssistantPill />
		</MemoryRouter>,
	);
const press = (key: string, shift = false) =>
	fireEvent.keyDown(globalThis as unknown as Element, {
		key,
		code: `Key${key.toUpperCase()}`,
		metaKey: isMac,
		ctrlKey: !isMac,
		shiftKey: shift,
	});
const startLead = () => {
	const lead = reserveLeader("k", "claude").bind("run-1", "/p");
	if (!lead) throw new Error("no leader");
	return lead;
};
const move = () => screen.getByRole("button", { name: text(Agents.AssistantMove) });
const frame = () => move().closest("section") as HTMLElement;

it("is one pill with a start control before an assistant exists", async () => {
	renderPill();
	expect(await screen.findByRole("button", { name: text(Agents.AssistantStart) })).toBeTruthy();
	expect(screen.queryByRole("textbox")).toBeNull();
});

it("shows a text field and a microphone once the assistant is live", () => {
	startLead();
	renderPill();
	expect(screen.getByRole("textbox", { name: text(Agents.AssistantAsk) })).toBeTruthy();
	expect(screen.getByRole("button", { name: text(Agents.AssistantMicOff) })).toBeTruthy();
});

it("types a message to the lead on Enter and clears the field", async () => {
	startLead();
	renderPill();
	const field = screen.getByRole("textbox", { name: text(Agents.AssistantAsk) }) as HTMLInputElement;
	fireEvent.change(field, { target: { value: " build it " } });
	await act(async () => {
		fireEvent.submit(field.closest("form") as HTMLFormElement);
	});
	expect(input.send).toHaveBeenCalledWith("run-1", "build it", false, expect.any(Function));
	expect(field.value).toBe("");
});

it("keeps the text and says so when the lead is gone", async () => {
	startLead();
	input.send.mockResolvedValueOnce(false);
	renderPill();
	const field = screen.getByRole("textbox", { name: text(Agents.AssistantAsk) }) as HTMLInputElement;
	fireEvent.change(field, { target: { value: "hello" } });
	await act(async () => {
		fireEvent.submit(field.closest("form") as HTMLFormElement);
	});
	expect(field.value).toBe("hello");
	expect(screen.getByRole("alert").textContent).toBe(text(Agents.VoiceErrorAssistantMissing));
});

it("hides from its button and from the shortcut, and comes back with the shortcut", () => {
	startLead();
	renderPill();
	fireEvent.click(screen.getByRole("button", { name: text(Agents.AssistantMore) }));
	fireEvent.click(screen.getByRole("menuitem", { name: text(Agents.AssistantHide) }));
	expect(screen.queryByRole("textbox")).toBeNull();
	expect(localStorage.getItem("lazify.assistant-shown")).toBe("false");
	press("j");
	expect(screen.getByRole("textbox", { name: text(Agents.AssistantAsk) })).toBe(document.activeElement);
	press("j");
	expect(screen.queryByRole("textbox")).toBeNull();
});

it("moves and saves when dragged by the logo handle", () => {
	renderPill();
	const before = frame().style.left;
	fireEvent.pointerDown(move(), { pointerId: 1, clientX: 500, clientY: 700 });
	fireEvent.pointerMove(move(), { pointerId: 1, clientX: 400, clientY: 600 });
	fireEvent.pointerUp(move(), { pointerId: 1 });
	expect(frame().style.left).not.toBe(before);
	expect(JSON.parse(localStorage.getItem("lazify.assistant-dock") ?? "null")).toMatchObject({ x: expect.any(Number) });
});

it("opens centred and clamps a saved position into the window", () => {
	renderPill();
	expect(frame().style.left).toBe("480px");
	cleanup();
	localStorage.setItem("lazify.assistant-dock", JSON.stringify({ x: 5000, y: -40 }));
	renderPill();
	expect(frame().style.left).toBe("952px");
	expect(frame().style.top).toBe("48px");
	fireEvent.keyDown(move(), { key: "ArrowLeft" });
	expect(frame().style.left).toBe("936px");
});

it("keeps a saved position out of the title bar, where full screen can hide it", () => {
	localStorage.setItem("lazify.assistant-dock", JSON.stringify({ x: 100, y: 10 }));
	renderPill();
	expect(frame().style.top).toBe("48px");
});

it("types into a lead that has not started a swarm, and fails closed once it is revoked", async () => {
	const lead = startLead();
	expect(await sendToAssistant(lead, " build it ")).toBe("sent");
	act(() => clearLeaders());
	input.send.mockClear();
	expect(await sendToAssistant(lead, "again")).toBe("assistant-missing");
	expect(input.send).not.toHaveBeenCalled();
});

it("turns the microphone on and off from the button and from the mute shortcut", async () => {
	vi.mocked(createVoiceRecorder).mockReturnValue({
		start: async () => undefined,
		stop: async () => ({ text: "", heardSpeech: false, locale: "en" }),
		cancel: async () => undefined,
	});
	startLead();
	renderPill();
	const mic = () => screen.getByRole("button", { name: /microphone|recording/i });
	expect(mic().getAttribute("aria-pressed")).toBe("true");
	await act(async () => void fireEvent.click(mic()));
	expect(mic().getAttribute("aria-pressed")).toBe("false");
	await act(async () => void press("j", true));
	expect(mic().getAttribute("aria-pressed")).toBe("true");
	await act(async () => void press("j", true));
	expect(mic().getAttribute("aria-pressed")).toBe("false");
});
