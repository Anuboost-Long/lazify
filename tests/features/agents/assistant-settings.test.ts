// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/platform/agent-server", () => ({
	startAgentServer: vi.fn(async () => 8899),
	stopAgentServer: vi.fn(async () => undefined),
}));

import {
	assistantSettings,
	PERSONALITY_MAX_LENGTH,
	SPEED,
	updateAssistantSettings,
} from "@/features/agents/lib/assistant/assistant-settings";
import { clearLeaders } from "@/features/agents/lib/swarm/swarm-leaders";
import { leadLaunch, startSwarmServer, stopSwarmServer } from "@/features/agents/lib/swarm/swarm-server";

const DEFAULTS = {
	agent: "",
	model: "",
	accountId: "",
	speed: 1,
	volume: 1,
	textReplies: true,
	personality: "",
	callMe: "",
};

beforeEach(() => {
	globalThis.lazify = Object.fromEntries(
		["onPtyData", "onScriptStatus", "onSessionKilled", "onAgentAttention", "onAgentDone"].map((name) => [
			name,
			() => () => undefined,
		]),
	) as never;
	localStorage.clear();
	updateAssistantSettings(DEFAULTS);
});

afterEach(clearLeaders);

function launchedArgs(agentId: string) {
	const { args } = leadLaunch(agentId, true)();
	clearLeaders();
	return args;
}

it("starts with the model and account left to the app, normal speed, full volume and text replies on", () => {
	expect(assistantSettings()).toEqual(DEFAULTS);
});

it("keeps what was chosen in storage, and tells subscribers", () => {
	updateAssistantSettings({ speed: 1.5, textReplies: false });
	expect(JSON.parse(localStorage.getItem("lazify.assistant-settings")!)).toMatchObject({
		speed: 1.5,
		textReplies: false,
	});
	expect(assistantSettings().speed).toBe(1.5);
});

it("starts the assistant with the Claude model that was chosen, and with none when left on default", async () => {
	await startSwarmServer();
	const launchArgs = () => launchedArgs("claude");
	expect(launchArgs()).not.toContain("--model");
	updateAssistantSettings({ model: "sonnet" });
	const args = launchArgs();
	expect(args[args.indexOf("--model") + 1]).toBe("sonnet");
	await stopSwarmServer();
});

it("passes a Codex model as a config override, and ignores a model that belongs to the other agent", async () => {
	await startSwarmServer();
	updateAssistantSettings({ model: "gpt-6.3-astra" });
	const codex = launchedArgs("codex");
	expect(codex).toContain('model="gpt-6.3-astra"');
	expect(launchedArgs("claude")).not.toContain("--model");
	updateAssistantSettings({ model: "sonnet" });
	expect(launchedArgs("codex").some((arg) => arg.startsWith("model="))).toBe(false);
	await stopSwarmServer();
});

it("keeps the speed inside what the voice engine accepts", () => {
	expect(SPEED).toEqual({ min: 0.5, max: 2, step: 0.1 });
});

it("keeps the personality and what the assistant calls the user", () => {
	updateAssistantSettings({ personality: "Relaxed and friendly", callMe: "bro" });
	expect(JSON.parse(localStorage.getItem("lazify.assistant-settings")!)).toMatchObject({
		personality: "Relaxed and friendly",
		callMe: "bro",
	});
});

it("cuts a saved personality to its length limit and ignores a saved name that is not text", async () => {
	localStorage.setItem(
		"lazify.assistant-settings",
		JSON.stringify({ personality: "y".repeat(PERSONALITY_MAX_LENGTH + 50), callMe: 7 }),
	);
	vi.resetModules();
	const { assistantSettings: reloaded } = await import("@/features/agents/lib/assistant/assistant-settings");
	expect(reloaded().personality).toHaveLength(PERSONALITY_MAX_LENGTH);
	expect(reloaded().callMe).toBe("");
});
