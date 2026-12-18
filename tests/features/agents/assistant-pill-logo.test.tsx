// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AssistantPill } from "@/features/agents/components/assistant/AssistantPill";
import { assistantSayTool, dismissSay } from "@/features/agents/lib/assistant/say/assistant-say";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";
vi.mock("@/platform/assistant-notify", () => ({ notifyWhenAway: async () => {} }));

const input = vi.hoisted(() => ({ send: vi.fn(async (..._args: unknown[]) => true) }));
vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => ({ sendWorkerInput: input.send }));
vi.mock("@/platform/speech", () => ({ createVoiceRecorder: vi.fn() }));
vi.mock("@/features/agents/hooks/use-monitor-panels", () => ({
	useMonitorPanels: () => ({ panels: [], start: vi.fn(async () => null), promote: vi.fn(async () => null) }),
}));

const { Agents } = translation;
const text = (key: string) => i18n.t(key);
const projects = [{ projectName: "p", projectPath: "/p" }] as never;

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
	dismissSay();
	vi.unstubAllGlobals();
	input.send.mockClear();
});

const renderPill = () =>
	render(
		<MemoryRouter>
			<AssistantPill projects={projects} />
		</MemoryRouter>,
	);

it("pulses while working until a question arrives and focuses typing", async () => {
	const leader = reserveLeader("k", "claude", true).bind("run", "/p");
	renderPill();
	const logo = screen.getByRole("button", { name: text(Agents.AssistantMove) });
	expect(logo.closest("section")?.getAttribute("popover")).toBe("manual");
	expect(logo.className).not.toContain("animate-pulse");
	const field = screen.getByRole("textbox");
	fireEvent.change(field, { target: { value: "open settings" } });
	await act(async () => {
		fireEvent.submit(field.closest("form")!);
	});
	expect(screen.getByRole("status").textContent).toBe(text(Agents.AssistantWorking));
	expect(screen.getByRole("status").className).toContain("rounded-full");
	expect(logo.className).toContain("motion-safe:animate-pulse");
	await act(async () => {
		await assistantSayTool.run({ text: "Which tab?", kind: "question" }, { leader } as SwarmHost);
	});
	expect(screen.queryByText(text(Agents.AssistantWorking))).toBeNull();
	expect(screen.getByRole("alert").textContent).toBe("Which tab?");
	expect(screen.getByRole("alert").className).toContain("rounded-2xl");
	expect(screen.getByRole("alert").className).not.toContain("rounded-full");
	expect(document.activeElement).toBe(field);
	expect(logo.className).toContain("ring-success");
});
it("mutes mid-phrase without transcribing or sending it", async () => {
	reserveLeader("k", "claude", true).bind("run", "/p");
	vi.mocked(createVoiceRecorder).mockReturnValue({
		start: async () => {},
		stop: async () => ({ text: "Open settings.", heardSpeech: true, locale: "en" }),
		cancel: async () => {},
	});
	renderPill();
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name: text(Agents.AssistantMicOff) }));
	});
	const mic = screen.getByRole("button", { name: text(Agents.AssistantMicOff) });
	expect(mic.getAttribute("aria-pressed")).toBe("false");
	await act(async () => {
		fireEvent.click(mic);
	});
	expect(mic.getAttribute("aria-pressed")).toBe("true");
	expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("");
	expect(input.send).not.toHaveBeenCalled();
});

it("opens the bar on click, not on hover, and a drag does not toggle it", async () => {
	reserveLeader("k", "claude", true).bind("run", "/p");
	renderPill();
	const logo = screen.getByRole("button", { name: text(Agents.AssistantMove) });
	expect(logo.getAttribute("aria-expanded")).toBe("false");
	fireEvent.mouseEnter(logo);
	fireEvent.pointerEnter(logo);
	expect(logo.getAttribute("aria-expanded")).toBe("false");
	fireEvent.click(logo);
	expect(logo.getAttribute("aria-expanded")).toBe("true");
	fireEvent.click(logo);
	expect(logo.getAttribute("aria-expanded")).toBe("false");
	fireEvent.pointerDown(logo, { pointerId: 1, clientX: 0, clientY: 0 });
	fireEvent.pointerMove(logo, { pointerId: 1, clientX: 40, clientY: 0 });
	fireEvent.pointerUp(logo, { pointerId: 1 });
	fireEvent.click(logo);
	expect(logo.getAttribute("aria-expanded")).toBe("false");
});
