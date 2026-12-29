// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { queueLeadNotice } from "@/features/agents/lib/swarm/lead-notices";
import { sendWorkerInput } from "@/features/agents/lib/swarm/swarm-input";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";

const listeners = new Set<(event: { runId: string; data: string; seq?: number }) => void>();
const exits = new Set<(event: { runId: string; status: string }) => void>();
const write = vi.fn();
let backlog = { data: "", seq: 0 };

const emit = (data: string) => {
	for (const listener of [...listeners]) listener({ runId: "r", data });
};

const CLEAR = "\x1b[2J\x1b[H";
const TRUST = `${CLEAR}Do you trust the files in this folder?\r\n\r\n❯ 1. Yes, proceed\r\n  2. No, exit\r\n\r\nEnter to confirm · Esc to exit\r\n`;
const TRUST_EXIT_SELECTED = `${CLEAR}Trust this folder?\r\n/w/demo\r\n\r\n  Yes, I trust this folder\r\n❯ No, exit\r\n`;
const PERMISSION = `${CLEAR}Bash command\r\n  rm -rf build\r\nDo you want to proceed?\r\n❯ 1. Yes\r\n  2. Yes, and don't ask again\r\n  3. No\r\n\r\nEsc to cancel\r\n`;
const COMPOSER = "────────\r\n❯ \r\n────────\r\n  ? for shortcuts\r\n";

beforeEach(() => {
	vi.useFakeTimers();
	backlog = { data: "", seq: 0 };
	vi.stubGlobal("lazify", {
		ptyWrite: write,
		ptyBacklog: async () => backlog,
		onPtyData: (listener: Parameters<(typeof listeners)["add"]>[0]) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		onScriptStatus: (listener: Parameters<(typeof exits)["add"]>[0]) => {
			exits.add(listener);
			return () => exits.delete(listener);
		},
		onSessionKilled: () => () => undefined,
	});
});

afterEach(() => {
	clearLeaders();
	expect([listeners.size, exits.size]).toEqual([0, 0]);
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

it.each([
	["with Yes selected", TRUST],
	["with No, exit selected", TRUST_EXIT_SELECTED],
])("types nothing into a trust question %s and delivers once the user has answered", async (_case, screen) => {
	const delivery = sendWorkerInput("r", "fix the file", true);
	await vi.advanceTimersByTimeAsync(0);
	emit(screen);
	await vi.advanceTimersByTimeAsync(600_000);
	expect(write).not.toHaveBeenCalled();
	expect(await sendWorkerInput("r", "a follow-up", false)).toBe(false);

	emit(CLEAR + COMPOSER);
	await vi.advanceTimersByTimeAsync(2_000);
	expect(await delivery).toBe(true);
	expect(write.mock.calls).toEqual([
		["r", "fix the file"],
		["r", "\r"],
	]);
});

it("gives up when the session ends at the trust question", async () => {
	backlog = { data: TRUST, seq: 1 };
	const delivery = sendWorkerInput("r", "fix the file", true);
	await vi.advanceTimersByTimeAsync(20_000);
	for (const exit of [...exits]) exit({ runId: "r", status: "done" });
	expect(await delivery).toBe(false);
	expect(write).not.toHaveBeenCalled();
});

it.each([
	["a permission prompt", PERMISSION],
	["a trust question", TRUST],
])("refuses a follow-up while %s is open, because Return would answer it", async (_case, screen) => {
	backlog = { data: screen, seq: 1 };
	const delivery = sendWorkerInput("r", "please carry on", false);
	await vi.advanceTimersByTimeAsync(10_000);
	expect(await delivery).toBe(false);
	expect(write).not.toHaveBeenCalled();
});

it("withholds Return when a permission prompt opens after the paste", async () => {
	backlog = { data: COMPOSER, seq: 1 };
	const delivery = sendWorkerInput("r", "please carry on", false);
	await vi.advanceTimersByTimeAsync(0);
	emit(PERMISSION);
	await vi.advanceTimersByTimeAsync(1_000);
	expect(await delivery).toBe(false);
	expect(write.mock.calls).toEqual([["r", "please carry on"]]);
});

it.each([
	["an answered prompt is still above the composer", PERMISSION + COMPOSER, "go on"],
	["the agent's reply ends with a numbered list", `${CLEAR}● Done:\r\n  1. One\r\n  2. Two\r\n${COMPOSER}`, "go on"],
])("still sends when %s", async (_case, screen, text) => {
	backlog = { data: screen, seq: 1 };
	const delivery = sendWorkerInput("r", text, false);
	await vi.advanceTimersByTimeAsync(1_000);
	expect(await delivery).toBe(true);
});

it.each(["1. Fix the login\n2. Add a test", "Do you trust the files in this folder? Say no, exit"])(
	"presses Return when the message itself looks like a menu: %s",
	async (text) => {
		backlog = { data: COMPOSER, seq: 1 };
		const delivery = sendWorkerInput("r", text, false);
		await vi.advanceTimersByTimeAsync(0);
		emit(`${CLEAR}❯ ${text.replace("\n", "\r\n  ")}\r\n────────\r\n`);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(await delivery).toBe(true);
	},
);

it("holds a lead's notice while the lead is asking for permission, then sends it", async () => {
	const leader = reserveLeader("key", "claude").bind("r", "/w/demo")!;
	backlog = { data: PERMISSION, seq: 1 };
	void queueLeadNotice(leader, "Worker A is done", (text) => sendWorkerInput("r", text, false));
	await vi.advanceTimersByTimeAsync(60_000);
	expect(write).not.toHaveBeenCalled();

	backlog = { data: PERMISSION + CLEAR + COMPOSER, seq: 2 };
	await vi.advanceTimersByTimeAsync(10_000);
	expect(write.mock.calls).toEqual([
		["r", "Worker A is done"],
		["r", "\r"],
	]);
});
