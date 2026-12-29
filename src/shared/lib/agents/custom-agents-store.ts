import { appDataPath, readTextFile, writeTextFile } from "@/platform/folders";
import { inTurn } from "@/shared/lib/in-turn";

/**
 * User-defined agents, persisted alongside the app's other data.
 *
 * A custom agent is just a display name, an optional icon image (stored inline
 * as a data URL so it travels with the entry) and a shell command to launch —
 * the agent-registry turns that command into a PTY the same way built-ins run.
 */

export interface CustomAgent {
	id: string;
	label: string;
	command: string;
	/** Optional icon, stored as a data URL. */
	image?: string;
}

export interface CustomAgentInput {
	label: string;
	command: string;
	image?: string;
}

async function storeFilePath(): Promise<string> {
	return `${await appDataPath()}/custom-agents.json`;
}

function slug(input: string): string {
	return input
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

async function readStored(): Promise<CustomAgent[]> {
	const parsed: unknown = JSON.parse((await readTextFile(await storeFilePath())) ?? "[]");
	return Array.isArray(parsed) ? (parsed as CustomAgent[]) : [];
}

export const listCustomAgents = (): Promise<CustomAgent[]> => readStored().catch(() => []);

const oneChangeAtATime = inTurn();

/** A file that can't be read is left as it is, so a change never replaces every agent with none. */
function update(change: (agents: CustomAgent[]) => CustomAgent[]): Promise<void> {
	return oneChangeAtATime(async () => {
		const changed = change(await readStored());
		await writeTextFile(await storeFilePath(), JSON.stringify(changed, null, 2));
	});
}

export async function getCustomAgent(id: string): Promise<CustomAgent | null> {
	return (await listCustomAgents()).find((agent) => agent.id === id) ?? null;
}

export async function addCustomAgent(input: CustomAgentInput): Promise<CustomAgent> {
	// `custom-` prefix keeps generated ids clear of the built-in agent ids.
	const base = `custom-${slug(input.label) || "agent"}`;

	const agent: CustomAgent = {
		id: base,
		label: input.label.trim(),
		command: input.command.trim(),
		...(input.image ? { image: input.image } : {}),
	};

	await update((agents) => {
		const taken = new Set(agents.map(({ id }) => id));
		for (let index = 2; taken.has(agent.id); index += 1) agent.id = `${base}-${String(index)}`;

		return [...agents, agent];
	});
	return agent;
}

export async function removeCustomAgent(id: string): Promise<void> {
	await update((agents) => agents.filter((agent) => agent.id !== id));
}
