import type { ChainError } from "@chain/sdk";

import type { AutopilotSettings } from "@/shared/lib/agents/autopilot-store";

import { appDataPath, readTextFile, writeTextFile } from "./folders";
import { oneAtATime } from "./one-at-a-time";

export type { AutopilotSettings } from "@/shared/lib/agents/autopilot-store";

const STORE_FILE = "agent-autopilot.json";

const OFF: AutopilotSettings = { enabled: false, excludedProjects: [] };

const inTurn = oneAtATime();
let current = OFF;

async function storePath() {
	return `${await appDataPath()}/${STORE_FILE}`;
}

function parseSettings(text: string | null): AutopilotSettings {
	try {
		const parsed = JSON.parse(text ?? "") as Partial<AutopilotSettings>;

		return {
			enabled: parsed.enabled === true,
			excludedProjects: Array.isArray(parsed.excludedProjects) ? parsed.excludedProjects : [],
		};
	} catch {
		return OFF;
	}
}

/** Rejects when the file is there but can't be read, so a change is never saved over excluded projects it didn't see. */
async function savedSettings(): Promise<AutopilotSettings> {
	const text = await readTextFile(await storePath()).catch((error: unknown) => {
		// Not valid text: damaged for good, unlike a file that is only locked or refused.
		if ((error as Partial<ChainError> | null)?.code === "INVALID_ARGUMENT") return null;
		throw error;
	});

	return parseSettings(text);
}

export function autopilotSettings(): Promise<AutopilotSettings> {
	return inTurn(async () => {
		current = await savedSettings().catch(() => OFF);

		return current;
	});
}

async function save(settings: AutopilotSettings): Promise<AutopilotSettings> {
	await writeTextFile(await storePath(), JSON.stringify(settings, null, 2));
	current = settings;

	return settings;
}

export function setAutopilot(enabled: boolean): Promise<AutopilotSettings> {
	return inTurn(async () => save({ ...(await savedSettings()), enabled }));
}

export function setAutopilotProject(projectPath: string, enabled: boolean): Promise<AutopilotSettings> {
	return inTurn(async () => {
		const settings = await savedSettings();
		const excluded = settings.excludedProjects.filter((entry) => entry !== projectPath);

		return save({ ...settings, excludedProjects: enabled ? excluded : [...excluded, projectPath] });
	});
}

export function isAutopilotActive(projectPath: string): boolean {
	return current.enabled && !current.excludedProjects.includes(projectPath);
}
