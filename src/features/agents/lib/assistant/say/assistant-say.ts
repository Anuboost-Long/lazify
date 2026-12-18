import { notifyWhenAway } from "@/platform/assistant-notify";
import { markStage } from "@/shared/lib/agents/assistant-timing";

import { isCurrentLeader } from "../../swarm/swarm-leaders";
import { Refusal, type SwarmTool } from "../../swarm/swarm-tools";
import { speak } from "./spoken-replies";

export type SayKind = "info" | "question";

export interface Say {
	id: number;
	text: string;
	kind: SayKind;
}

const MAX_CHARACTERS = 280;
const listeners = new Set<() => void>();
let current: Say | null = null;
let nextId = 1;

export const currentSay = () => current;

export function subscribeSay(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function publish(next: Say | null) {
	current = next;
	for (const listener of listeners) listener();
}

export const dismissSay = () => publish(null);

export const assistantSayTool: SwarmTool = {
	name: "assistant_say",
	description: `Show the result or question in one or two sentences, ${MAX_CHARACTERS} characters maximum. Use kind question to wait for an answer. After success, end the turn without further text.`,
	inputSchema: {
		type: "object",
		properties: { text: { type: "string" }, kind: { type: "string", enum: ["info", "question"] } },
		required: ["text"],
	},
	async run({ text, kind }, host) {
		if (!host.leader || !isCurrentLeader(host.leader) || !host.leader.assistant)
			throw new Refusal("Only Lazify's assistant can speak to the user.");
		if (typeof text !== "string" || !text.trim()) throw new Refusal('Provide non-empty text for "text".');
		if (text.trim().length > MAX_CHARACTERS)
			throw new Refusal(`Shorten to one or two sentences, ${MAX_CHARACTERS} characters at most.`);
		if (kind !== undefined && kind !== "info" && kind !== "question")
			throw new Refusal('Use "info" or "question" for kind.');

		const line = text.trim().replace(/\s+/g, " ");
		publish({ id: nextId++, text: line, kind: kind ?? "info" });
		markStage("reply-shown");
		void notifyWhenAway(line).catch(() => undefined);
		void speak(line);
		return { result: { shown: true } };
	},
};
