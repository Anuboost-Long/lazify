// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { sendWorkerInput } from "./swarm-input";
import { leadLaunch, startSwarmServer, stopSwarmServer } from "./swarm-server";

vi.mock("@/platform/agent-server", () => ({
	startAgentServer: vi.fn(async () => 8899),
	stopAgentServer: vi.fn(async () => undefined),
}));

const listeners = new Set<(event: { runId: string; data: string; seq?: number }) => void>();
const write = vi.fn();
let backlog = { data: "", seq: 0 };
const emit = (data: string, seq?: number) => {
	for (const listener of listeners) listener({ runId: "r", data, seq });
};

const TITLE = "This conversation is open in another app";
const DIALOG = `${TITLE}\r\nClose it there and press R to continue here.\r\n\r\n  r retry   f fork\r\n`;
const COMPOSER = "\r\n› Ask Codex to do anything\r\n  ? for shortcuts\r\n";
const CLEAR = "\x1b[2J\x1b[H";

beforeEach(() => {
	vi.useFakeTimers();
	listeners.clear();
	backlog = { data: "", seq: 0 };
	const none = () => () => undefined;
	vi.stubGlobal("lazify", {
		ptyWrite: write,
		ptyBacklog: async () => backlog,
		onPtyData: (listener: Parameters<(typeof listeners)["add"]>[0]) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		onScriptStatus: none,
		onSessionKilled: none,
		onAgentAttention: none,
		onAgentDone: none,
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

async function send(initial = false, during?: () => void) {
	const delivery = sendWorkerInput("r", "fix the file", initial);
	await vi.advanceTimersByTimeAsync(0);
	during?.();
	await vi.runAllTimersAsync();
	return delivery;
}

it.each([true, false])("writes nothing into the held dialog from the backlog (initial %s)", async (initial) => {
	backlog = { data: DIALOG, seq: 1 };
	expect(await send(initial)).toBe(false);
	expect(write).not.toHaveBeenCalled();
});

it("recognises live output with ANSI codes, wrapping and a split phrase", async () => {
	const delivered = await send(true, () => {
		emit("\x1b[?1049h\x1b[2J\x1b[3;5H\x1b[1mThis conversation is op", 1);
		emit("en in \x1b[36manother\x1b[0m\x1b[4;5Happ\x1b[6;5Hr ret", 2);
		emit("ry\x1b[7;5H\x1b[2mf\x1b[0m fork", 3);
	});
	expect(delivered).toBe(false);
	expect(write).not.toHaveBeenCalled();
});

it("withholds Return when the dialog appears after the paste", async () => {
	const delivery = sendWorkerInput("r", "fix the file", false);
	await vi.advanceTimersByTimeAsync(0);
	emit(DIALOG, 1);
	await vi.runAllTimersAsync();
	expect(await delivery).toBe(false);
	expect(write.mock.calls).toEqual([["r", "fix the file"]]);
});

it.each([
	["its choice is marked like a composer line", DIALOG.replace("  r retry", "› r retry")],
	["another of its choices is marked", `${DIALOG}› command center\r\n`],
])("refuses the dialog when %s", async (_case, data) => {
	backlog = { data, seq: 1 };
	expect(await send()).toBe(false);
	expect(write).not.toHaveBeenCalled();
});

it("presses Return when the pasted text itself quotes the dialog", async () => {
	const text = `Handle "${TITLE}" with r retry and f fork`;
	const delivery = sendWorkerInput("r", text, false);
	await vi.advanceTimersByTimeAsync(0);
	emit(`${CLEAR}› ${text}`, 1);
	await vi.runAllTimersAsync();
	expect(await delivery).toBe(true);
	expect(write.mock.calls).toEqual([
		["r", text],
		["r", "\r"],
	]);
});

it.each([
	["a quoted dialog sits above a composer holding a command", `${DIALOG}\r\n› Continue with the next step\r\n`],
	["a retry redrew the session", DIALOG + CLEAR + COMPOSER],
	["a reply quotes the whole dialog above the composer", DIALOG + COMPOSER],
	["a reply quotes only the title", `• It said "${TITLE}".${COMPOSER}`],
	["the quote scrolled away", DIALOG + "line\r\n".repeat(120)],
])("types once %s", async (_case, data) => {
	backlog = { data, seq: 1 };
	expect(await send()).toBe(true);
	expect(write.mock.calls).toEqual([
		["r", "fix the file"],
		["r", "\r"],
	]);
});

it("skips live output the backlog already covers", async () => {
	backlog = { data: DIALOG + CLEAR + COMPOSER, seq: 5 };
	expect(await send(true, () => emit(CLEAR + DIALOG, 4))).toBe(true);
});

it.each([false, true])("starts a Codex lead without built-in subagents (assistant %s)", async (assistant) => {
	await startSwarmServer();
	const { args } = leadLaunch("codex", assistant)();
	expect(args[args.indexOf("agents.enabled=false") - 1]).toBe("-c");
	await stopSwarmServer();
});
