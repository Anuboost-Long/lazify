// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AssistantPill } from "@/features/agents/components/assistant/AssistantPill";
import { dismissSay } from "@/features/agents/lib/assistant/say/assistant-say";
import { clearLeaders, reserveLeader, revokeLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";

const input = vi.hoisted(() => ({ send: vi.fn(async (..._args: unknown[]) => true) }));
const monitor = vi.hoisted(() => ({ start: vi.fn(), clear: vi.fn() }));
vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/platform/assistant-notify", () => ({ notifyWhenAway: async () => {} }));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => ({ sendWorkerInput: input.send }));
vi.mock("@/platform/speech", () => ({ createVoiceRecorder: vi.fn() }));
vi.mock("@/platform/folders", () => ({ appDataPath: async () => "/data", createFolder: async () => {} }));
vi.mock("@/shared/lib/agents/accounts-store", () => ({
	listAgentAccounts: async () => ({ accounts: [], activeId: "default" }),
}));
vi.mock("@/shared/lib/agents/folder-trust", () => ({ claudeFolderTrust: async () => "trusted" }));
vi.mock("@/features/agents/lib/swarm/swarm-server", async (original) => ({
	...(await original<typeof import("@/features/agents/lib/swarm/swarm-server")>()),
	startSwarmServer: async () => {},
	swarmServerState: () => ({ status: "running" }),
	leadLaunch: () => ({}),
}));
vi.mock("@/features/agents/hooks/use-monitor-panels", () => ({
	useMonitorPanels: () => ({ panels: [], start: monitor.start, clear: monitor.clear, promote: vi.fn() }),
}));

const { Agents } = translation;
const text = (key: string) => i18n.t(key);
const recorder = {
	start: vi.fn(async () => undefined),
	stop: vi.fn(async () => ({ text: "", heardSpeech: false, locale: "en" })),
	cancel: vi.fn(async () => undefined),
};

beforeEach(() => {
	vi.stubGlobal("lazify", {
		listAgents: async () => [{ id: "claude", label: "Claude", available: true }],
		ptyWrite: vi.fn(),
	});
	Object.assign(globalThis, { innerWidth: 1000, innerHeight: 800 });
	localStorage.clear();
	vi.mocked(createVoiceRecorder).mockReturnValue(recorder as never);
	monitor.clear.mockImplementation(async (runId: string) => revokeLeader(runId));
});
afterEach(() => {
	cleanup();
	clearLeaders();
	dismissSay();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const renderPill = () =>
	render(
		<MemoryRouter>
			<AssistantPill />
		</MemoryRouter>,
	);
const orb = () => screen.getByRole("button", { name: text(Agents.AssistantMove) });
const field = () => screen.getByRole("textbox", { name: text(Agents.AssistantAsk) }) as HTMLInputElement;
const submit = () => fireEvent.submit(field().closest("form") as HTMLFormElement);
const hide = () => {
	fireEvent.click(screen.getByRole("button", { name: text(Agents.AssistantMore) }));
	fireEvent.click(screen.getByText(text(Agents.AssistantHide)));
};

it("closes an assistant that finishes starting after the bar was hidden", async () => {
	let finish!: () => void;
	monitor.start.mockImplementation(
		() =>
			new Promise((resolve) => {
				finish = () => {
					reserveLeader("k", "claude", true).bind("run", "/p");
					resolve("run");
				};
			}),
	);
	renderPill();
	fireEvent.click(orb());
	await screen.findByText("Claude");
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: text(Agents.AssistantStart) })));
	hide();
	expect(monitor.clear).not.toHaveBeenCalled();
	await act(async () => finish());
	expect(monitor.clear).toHaveBeenCalledExactlyOnceWith("run");
});

it("closes a running assistant once when the bar is hidden", async () => {
	reserveLeader("k", "claude", true).bind("run", "/p");
	renderPill();
	hide();
	await act(async () => {});
	expect(monitor.clear).toHaveBeenCalledExactlyOnceWith("run");
});

it("sends a request once when Enter is pressed twice", async () => {
	reserveLeader("k", "claude", true).bind("run", "/p");
	let sent!: (ok: boolean) => void;
	input.send.mockImplementationOnce(() => new Promise((resolve) => (sent = resolve)));
	renderPill();
	fireEvent.change(field(), { target: { value: "Run the tests" } });
	await act(async () => void submit());
	await act(async () => void submit());
	expect(screen.queryByText(/^Queued/)).toBeNull();
	await act(async () => sent(true));
	expect(input.send).toHaveBeenCalledTimes(1);
	expect(field().value).toBe("");
});

it("keeps what was typed while the previous request was being sent", async () => {
	reserveLeader("k", "claude", true).bind("run", "/p");
	let sent!: (ok: boolean) => void;
	input.send.mockImplementationOnce(() => new Promise((resolve) => (sent = resolve)));
	renderPill();
	fireEvent.change(field(), { target: { value: "First" } });
	await act(async () => void submit());
	fireEvent.change(field(), { target: { value: "Second thought" } });
	await act(async () => sent(true));
	expect(field().value).toBe("Second thought");
});

it("adds a late transcript to what was typed instead of replacing it", async () => {
	reserveLeader("k", "claude", true).bind("run", "/p");
	let heard!: (value: { text: string; heardSpeech: boolean; locale: string }) => void;
	recorder.stop.mockImplementationOnce(() => new Promise((resolve) => (heard = resolve)));
	renderPill();
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: text(Agents.AssistantMicOff) })));
	const { onSpeechEnd } = vi.mocked(createVoiceRecorder).mock.calls[0][0] as { onSpeechEnd: (h: boolean) => void };
	await act(async () => onSpeechEnd(true));
	fireEvent.change(field(), { target: { value: "Typed" } });
	fireEvent.change(field(), { target: { value: "" } });
	await act(async () => void fireEvent.click(screen.getByRole("button", { name: text(Agents.AssistantMicOff) })));
	fireEvent.change(field(), { target: { value: "Typed" } });
	await act(async () => heard({ text: "please open settings.", heardSpeech: true, locale: "en" }));
	expect(field().value).toMatch(/^Typed please open settings/i);
});

it("still opens from the keyboard after it was dragged", () => {
	reserveLeader("k", "claude", true).bind("run", "/p");
	renderPill();
	const button = orb();
	const pointer = (type: string, x: number) =>
		act(() => {
			const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 10 });
			Object.defineProperty(event, "pointerId", { value: 1 });
			button.dispatchEvent(event);
		});
	pointer("pointerdown", 10);
	pointer("pointermove", 60);
	pointer("pointerup", 60);
	fireEvent.click(button, { detail: 1 });
	expect(button.getAttribute("aria-expanded")).toBe("false");
	fireEvent.keyDown(button, { key: "Enter" });
	fireEvent.click(button, { detail: 0 });
	expect(button.getAttribute("aria-expanded")).toBe("true");
});

it("gives a queued request back when it can't be delivered", async () => {
	reserveLeader("k", "claude", true).bind("run", "/p");
	let sent!: (ok: boolean) => void;
	input.send.mockImplementationOnce(() => new Promise((resolve) => (sent = resolve))).mockResolvedValueOnce(false);
	renderPill();
	fireEvent.change(field(), { target: { value: "First" } });
	await act(async () => void submit());
	fireEvent.change(field(), { target: { value: "Second" } });
	await act(async () => void submit());
	expect(field().value).toBe("");
	await act(async () => sent(false));
	expect(input.send).toHaveBeenCalledTimes(2);
	expect(field().value).toContain("Second");
	expect(screen.getByRole("alert")).toBeTruthy();
});
