import { afterEach, expect, it } from "vitest";

import {
	clearLeaders,
	isHiddenAssistant,
	liveLeaders,
	reserveLeader,
	revokeLeader,
} from "@/features/agents/lib/swarm/swarm-leaders";

afterEach(clearLeaders);

it("keeps an assistant out of the monitor wall until it is revealed", () => {
	reserveLeader("a", "claude", true).bind("assistant-run", "/p");
	expect(isHiddenAssistant("assistant-run")).toBe(true);
	clearLeaders();
	reserveLeader("r", "claude", true, true).bind("revealed-run", "/p");
	expect(isHiddenAssistant("revealed-run")).toBe(false);
});

it("never hides an ordinary lead or an unknown run", () => {
	reserveLeader("l", "claude").bind("lead-run", "/p");
	expect(isHiddenAssistant("lead-run")).toBe(false);
	expect(isHiddenAssistant("missing")).toBe(false);
});

it("allows one assistant at a time, including one that is still starting", () => {
	const first = reserveLeader("a", "claude", true);
	expect(() => reserveLeader("b", "claude", true)).toThrow("An assistant is already running.");
	first.bind("run-1", "/p");
	expect(() => reserveLeader("c", "codex", true)).toThrow("An assistant is already running.");
	expect(() => reserveLeader("d", "codex")).not.toThrow();
	revokeLeader("run-1");
	expect(() => reserveLeader("e", "claude", true)).not.toThrow();
	expect(liveLeaders()).toHaveLength(0);
});

it("lets a cancelled assistant start make room for the next one", () => {
	reserveLeader("a", "claude", true).cancel();
	expect(() => reserveLeader("b", "claude", true)).not.toThrow();
});
