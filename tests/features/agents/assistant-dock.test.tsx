// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AssistantDock, sendToAssistant } from "@/features/agents/components/assistant/AssistantDock";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";

const input = vi.hoisted(() => ({ send: vi.fn(async (..._args: unknown[]) => true) }));
vi.mock("@/features/agents/lib/swarm/swarm-input", () => ({ sendWorkerInput: input.send }));
vi.mock("@/platform/speech", () => ({ createVoiceRecorder: vi.fn() }));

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

const dot = () => screen.getByRole("button", { name: "Move assistant" });
const frame = () => dot().closest("section") as HTMLElement;
const renderDock = () =>
	render(
		<AssistantDock projectPath="/p" panels={[]} start={vi.fn(async () => null)} promote={vi.fn(async () => null)} />,
	);

it("shows its panel and minimizes it from the button", async () => {
	renderDock();
	expect(screen.getByText("Not started")).toBeTruthy();
	expect(await screen.findByRole("group", { name: "Assistant agent" })).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Minimize assistant" }));
	expect(screen.queryByRole("group", { name: "Assistant agent" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Expand assistant" }));
	expect(await screen.findByRole("group", { name: "Assistant agent" })).toBeTruthy();
});

it("moves and saves when dragged by its handle", () => {
	renderDock();
	const before = frame().style.left;
	fireEvent.pointerDown(dot(), { pointerId: 1, clientX: 900, clientY: 700 });
	fireEvent.pointerMove(dot(), { pointerId: 1, clientX: 800, clientY: 600 });
	fireEvent.pointerUp(dot(), { pointerId: 1 });
	expect(frame().style.left).not.toBe(before);
	expect(JSON.parse(localStorage.getItem("lazify.assistant-dock") ?? "null")).toMatchObject({ x: expect.any(Number) });
});

it("clamps a saved position into the window", () => {
	localStorage.setItem("lazify.assistant-dock", JSON.stringify({ x: 5000, y: -40 }));
	renderDock();
	expect(frame().style.left).toBe("672px");
	expect(frame().style.top).toBe("8px");
});

it("stays put for a movement under the threshold", () => {
	renderDock();
	const before = frame().style.left;
	fireEvent.pointerDown(dot(), { pointerId: 1, clientX: 10, clientY: 10 });
	fireEvent.pointerMove(dot(), { pointerId: 1, clientX: 12, clientY: 11 });
	fireEvent.pointerUp(dot(), { pointerId: 1 });
	expect(frame().style.left).toBe(before);
	expect(localStorage.getItem("lazify.assistant-dock")).toBeNull();
});

it("nudges with the arrow keys", () => {
	renderDock();
	const before = Number.parseFloat(frame().style.left);
	fireEvent.keyDown(dot(), { key: "ArrowLeft" });
	expect(Number.parseFloat(frame().style.left)).toBe(before - 16);
});

it("types into a lead that has not started a swarm, and fails closed once it is revoked", async () => {
	const lead = reserveLeader("k", "claude").bind("run-1", "/p");
	if (!lead) throw new Error("no leader");
	expect(await sendToAssistant(lead, " build it ")).toBe("sent");
	expect(input.send).toHaveBeenCalledWith("run-1", "build it", false, expect.any(Function));
	act(() => clearLeaders());
	input.send.mockClear();
	expect(await sendToAssistant(lead, "again")).toBe("assistant-missing");
	expect(input.send).not.toHaveBeenCalled();
});
