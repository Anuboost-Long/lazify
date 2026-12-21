// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AssistantPill } from "@/features/agents/components/assistant/AssistantPill";
import { showCursor, hideCursor } from "@/features/agents/lib/app-control/cursor";
import { assistantSayTool, dismissSay } from "@/features/agents/lib/assistant/say/assistant-say";
import { turnOffSpokenReplies } from "@/features/agents/lib/assistant/say/spoken-replies";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import type { SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";

const input = vi.hoisted(() => ({ send: vi.fn(async (..._args: unknown[]) => true) }));
vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/platform/assistant-notify", () => ({ notifyWhenAway: async () => {} }));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => ({ sendWorkerInput: input.send }));
vi.mock("@/platform/speech", () => ({ createVoiceRecorder: vi.fn() }));
vi.mock("@/features/agents/hooks/use-monitor-panels", () => ({
	useMonitorPanels: () => ({ panels: [], start: vi.fn(async () => null), promote: vi.fn(async () => null) }),
}));

const { Agents } = translation;
const text = (key: string) => i18n.t(key);

beforeEach(() => {
	vi.stubGlobal("lazify", { listAgents: vi.fn(async () => []), ptyWrite: vi.fn() });
	Object.assign(globalThis, { innerWidth: 1000, innerHeight: 800 });
	localStorage.clear();
	vi.mocked(createVoiceRecorder).mockReturnValue({
		start: async () => undefined,
		stop: async () => ({ text: "", heardSpeech: false, locale: "en" }),
		cancel: async () => undefined,
	});
});

afterEach(() => {
	cleanup();
	clearLeaders();
	dismissSay();
	turnOffSpokenReplies();
	hideCursor();
	vi.unstubAllGlobals();
	input.send.mockClear();
});

const startLead = () => {
	const lead = reserveLeader("k", "claude", true).bind("run-1", "/p");
	if (!lead) throw new Error("no leader");
	return lead;
};
const field = () => screen.getByRole("textbox", { name: text(Agents.AssistantAsk) }) as HTMLInputElement;
const type = async (message: string) => {
	fireEvent.change(field(), { target: { value: message } });
	await act(async () => void fireEvent.submit(field().closest("form") as HTMLFormElement));
};
const renderPill = () =>
	render(
		<MemoryRouter>
			<AssistantPill />
		</MemoryRouter>,
	);

it("queues what is asked while the assistant is working, shows it, and sends it when the turn ends", async () => {
	const leader = startLead();
	renderPill();
	await type("first");
	await type("second");
	expect(input.send).toHaveBeenCalledTimes(1);
	expect(screen.getByText(`${text(Agents.AssistantQueued)}: second`)).toBeTruthy();

	await act(async () => {
		await assistantSayTool.run({ text: "Done with the first." }, { leader } as SwarmHost);
	});
	expect(input.send.mock.calls.map((call) => call[1])).toEqual(["first", "second"]);
	expect(screen.queryByText(`${text(Agents.AssistantQueued)}: second`)).toBeNull();
});

it("lets a queued request be cancelled before it is sent", async () => {
	const leader = startLead();
	renderPill();
	await type("first");
	await type("second");
	fireEvent.click(screen.getByRole("button", { name: text(Agents.AssistantQueuedCancel) }));
	expect(screen.queryByText(`${text(Agents.AssistantQueued)}: second`)).toBeNull();

	await act(async () => {
		await assistantSayTool.run({ text: "Done." }, { leader } as SwarmHost);
	});
	expect(input.send).toHaveBeenCalledTimes(1);
});

it("keeps the Working chip on one line, with the current action", async () => {
	startLead();
	renderPill();
	await type("first");
	const chip = screen.getByText(text(Agents.AssistantWorking));
	expect(chip.className).toContain("whitespace-nowrap");
	expect(chip.className).toContain("shrink-0");

	act(() => showCursor(document.createElement("button"), "Opening Settings"));
	expect(screen.getByRole("status", { name: "" }).textContent).toBe("Working: Opening Settings");
});

it("shows a reply of 280 characters in full, in text larger than the chip, with a close button that can be focused", async () => {
	const leader = startLead();
	renderPill();
	const reply = "a".repeat(280);
	await act(async () => {
		await assistantSayTool.run({ text: reply }, { leader } as SwarmHost);
	});
	const caption = screen.getByText(reply);
	expect(caption.textContent).toHaveLength(280);
	expect(caption.parentElement?.className).toContain("text-sm");
	expect(caption.parentElement?.className).toContain("max-w-full");
	const close = screen.getByRole("button", { name: text(Agents.AssistantCaptionDismiss) });
	expect(close.className).toContain("hover:bg-text/10!");
	expect(close.className).toContain("focus-visible:outline-accent");
});
