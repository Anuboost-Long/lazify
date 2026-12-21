// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AssistantPill } from "@/features/agents/components/assistant/AssistantPill";
import { updateAssistantSettings } from "@/features/agents/lib/assistant/assistant-settings";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";

const monitor = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/platform/assistant-notify", () => ({ notifyWhenAway: async () => {} }));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => ({ sendWorkerInput: async () => true }));
vi.mock("@/platform/speech", () => ({ createVoiceRecorder: vi.fn() }));
vi.mock("@/platform/folders", () => ({ appDataPath: async () => "/data", createFolder: async () => {} }));
vi.mock("@/shared/lib/agents/accounts-store", () => ({
	listAgentAccounts: async () => ({ accounts: [{ id: "work", label: "Work" }], activeId: "default" }),
}));
vi.mock("@/shared/lib/agents/folder-trust", () => ({ claudeFolderTrust: async () => "trusted" }));
vi.mock("@/features/agents/lib/swarm/swarm-server", async (original) => ({
	...(await original<typeof import("@/features/agents/lib/swarm/swarm-server")>()),
	startSwarmServer: async () => {},
	swarmServerState: () => ({ status: "running" }),
	leadLaunch: () => ({}),
}));
vi.mock("@/features/agents/hooks/use-monitor-panels", () => ({
	useMonitorPanels: () => ({ panels: [], start: monitor.start, promote: vi.fn(async () => null) }),
}));

const { Agents } = translation;
const text = (key: string) => i18n.t(key);
const recorder = { start: vi.fn(async () => {}), stop: vi.fn(), cancel: vi.fn(async () => {}) };

beforeEach(() => {
	vi.stubGlobal("lazify", {
		listAgents: vi.fn(async () => [{ id: "claude", label: "Claude", available: true }]),
	});
	localStorage.clear();
	Object.assign(globalThis, { innerWidth: 1000, innerHeight: 800 });
	vi.mocked(createVoiceRecorder).mockReturnValue(recorder as never);
	monitor.start.mockImplementation(async () => {
		reserveLeader("k", "claude", true).bind("run", "/p");
		return "run";
	});
});

afterEach(() => {
	cleanup();
	clearLeaders();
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
const mic = () => screen.getByRole("button", { name: text(Agents.AssistantMicOff) });
const pressStart = async () => {
	fireEvent.click(orb());
	await screen.findByText("Claude");
	fireEvent.click(screen.getByRole("button", { name: text(Agents.AssistantStart) }));
	await screen.findByRole("textbox", { name: text(Agents.AssistantAsk) });
};

it("keeps the bar open and listens after one press on Start", async () => {
	renderPill();
	await pressStart();
	expect(orb().getAttribute("aria-expanded")).toBe("true");
	expect(mic().getAttribute("aria-pressed")).toBe("false");
	expect(recorder.start).toHaveBeenCalledTimes(1);
});

it("does not collapse when Start swaps the start pill for the live pill, and closes only on the next click", async () => {
	renderPill();
	fireEvent.click(orb());
	await screen.findByText("Claude");
	expect(orb().getAttribute("aria-expanded")).toBe("true");
	fireEvent.click(screen.getByRole("button", { name: text(Agents.AssistantStart) }));
	await screen.findByRole("textbox", { name: text(Agents.AssistantAsk) });
	expect(orb().getAttribute("aria-expanded")).toBe("true");
	fireEvent.click(orb());
	expect(orb().getAttribute("aria-expanded")).toBe("false");
});

it("does not listen again by itself after the user mutes and the session is replaced", async () => {
	renderPill();
	await pressStart();
	await act(async () => void fireEvent.click(mic()));
	expect(mic().getAttribute("aria-pressed")).toBe("true");
	act(() => {
		clearLeaders();
		reserveLeader("k2", "claude", true).bind("run-2", "/p");
	});
	expect(mic().getAttribute("aria-pressed")).toBe("true");
	expect(recorder.start).toHaveBeenCalledTimes(1);
});

it("stays muted for an assistant that was already running", () => {
	reserveLeader("k", "claude", true).bind("run", "/p");
	renderPill();
	expect(mic().getAttribute("aria-pressed")).toBe("true");
	expect(recorder.start).not.toHaveBeenCalled();
});

it("starts the assistant under the account chosen in settings, and under none when it no longer exists", async () => {
	updateAssistantSettings({ accountId: "work" });
	renderPill();
	await pressStart();
	expect(monitor.start).toHaveBeenLastCalledWith(expect.objectContaining({ accountId: "work" }));

	cleanup();
	clearLeaders();
	updateAssistantSettings({ accountId: "removed" });
	renderPill();
	await pressStart();
	expect(monitor.start).toHaveBeenLastCalledWith(expect.objectContaining({ accountId: undefined }));
	updateAssistantSettings({ accountId: "" });
});
