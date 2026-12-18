import { afterEach, beforeEach, expect, it, vi } from "vitest";

const notify = vi.fn(async (_body: string) => undefined);
vi.mock("@/platform/assistant-notify", () => ({ notifyWhenAway: (body: string) => notify(body) }));
const speak = vi.fn(async (_text: string) => undefined);
vi.mock("@/features/agents/lib/assistant/say/spoken-replies", () => ({ speak: (text: string) => speak(text) }));

import { assistantSayTool, currentSay, dismissSay } from "@/features/agents/lib/assistant/say/assistant-say";
import { reserveLeader, revokeLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import { Refusal, type SwarmHost } from "@/features/agents/lib/swarm/swarm-tools";

let runId = 0;
function hostFor(assistant: boolean) {
	const id = `say-${++runId}`;
	const leader = reserveLeader(`key-${id}`, "claude", assistant).bind(id, "/demo");
	return { host: { leader } as SwarmHost, id };
}
const say = (args: Record<string, unknown>, host: SwarmHost) => assistantSayTool.run(args, host);

beforeEach(() => {
	notify.mockClear();
	speak.mockClear();
});
afterEach(() => dismissSay());

it("shows the line and asks for a notification", async () => {
	const { host, id } = hostFor(true);
	await say({ text: "  Two   tasks\nstarted. " }, host);
	expect(currentSay()).toMatchObject({ text: "Two tasks started.", kind: "info" });
	expect(notify).toHaveBeenCalledWith("Two tasks started.");
	expect(speak).toHaveBeenCalledWith("Two tasks started.");
	revokeLeader(id);
});

it("replaces the earlier line and keeps the kind", async () => {
	const { host, id } = hostFor(true);
	await say({ text: "First" }, host);
	await say({ text: "Delete the old branch?", kind: "question" }, host);
	expect(speak).toHaveBeenLastCalledWith("Delete the old branch?");
	expect(currentSay()).toMatchObject({ text: "Delete the old branch?", kind: "question" });
	dismissSay();
	expect(currentSay()).toBeNull();
	revokeLeader(id);
});

it("refuses anyone but the assistant lead, and bad input", async () => {
	const swarmLead = hostFor(false);
	await expect(say({ text: "hi" }, swarmLead.host)).rejects.toBeInstanceOf(Refusal);
	await expect(say({ text: "hi" }, {} as SwarmHost)).rejects.toBeInstanceOf(Refusal);
	const { host, id } = hostFor(true);
	await expect(say({ text: "  " }, host)).rejects.toBeInstanceOf(Refusal);
	await expect(say({ text: "x".repeat(281) }, host)).rejects.toThrow(/Shorten/);
	await expect(say({ text: "hi", kind: "loud" }, host)).rejects.toBeInstanceOf(Refusal);
	expect(currentSay()).toBeNull();
	expect(notify).not.toHaveBeenCalled();
	expect(speak).not.toHaveBeenCalled();
	revokeLeader(swarmLead.id);
	revokeLeader(id);
});
