export const ASSISTANT_AGENTS = ["claude", "codex"] as const;
export const ASSISTANT_MODELS: Record<string, readonly string[]> = {
	claude: ["opus", "sonnet", "haiku"],
	codex: ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6-luna"],
};
export const SPEED = { min: 0.5, max: 2, step: 0.1 };
export const VOLUME = { min: 0, max: 1, step: 0.05 };
export const PERSONALITY_MAX_LENGTH = 300;
export const CALL_ME_MAX_LENGTH = 40;

export interface AssistantSettings {
	agent: string;
	model: string;
	accountId: string;
	speed: number;
	volume: number;
	textReplies: boolean;
	personality: string;
	callMe: string;
}

const KEY = "lazify.assistant-settings";
const DEFAULTS: AssistantSettings = {
	agent: "",
	model: "",
	accountId: "",
	speed: 1,
	volume: 1,
	textReplies: true,
	personality: "",
	callMe: "",
};
const listeners = new Set<() => void>();

const clamp = (value: unknown, { min, max }: { min: number; max: number }, fallback: number) =>
	typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

const text = (value: unknown, maxLength: number) => (typeof value === "string" ? value.slice(0, maxLength) : "");

function read(): AssistantSettings {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
		return {
			agent: (ASSISTANT_AGENTS as readonly string[]).includes(saved.agent) ? saved.agent : DEFAULTS.agent,
			model: Object.values(ASSISTANT_MODELS).some((models) => models.includes(saved.model))
				? saved.model
				: DEFAULTS.model,
			accountId: typeof saved.accountId === "string" ? saved.accountId : DEFAULTS.accountId,
			speed: clamp(saved.speed, SPEED, DEFAULTS.speed),
			volume: clamp(saved.volume, VOLUME, DEFAULTS.volume),
			textReplies: typeof saved.textReplies === "boolean" ? saved.textReplies : DEFAULTS.textReplies,
			personality: text(saved.personality, PERSONALITY_MAX_LENGTH),
			callMe: text(saved.callMe, CALL_ME_MAX_LENGTH),
		};
	} catch {
		return DEFAULTS;
	}
}

let state = read();

export const assistantSettings = () => state;

export function subscribeAssistantSettings(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function updateAssistantSettings(patch: Partial<AssistantSettings>) {
	state = { ...state, ...patch };
	try {
		localStorage.setItem(KEY, JSON.stringify(state));
	} catch {
		// Kept for this session even when storage is unavailable.
	}
	for (const listener of listeners) listener();
}

export const modelFor = (agentId: string) => {
	const { model } = state;
	return ASSISTANT_MODELS[agentId]?.includes(model) ? model : "";
};
