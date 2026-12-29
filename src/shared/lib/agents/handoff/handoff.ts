import { redactTokens } from "@/features/agents/lib/app-control/snapshot/redact";
import {
	createFolder,
	deletePath,
	listFolderTree,
	movePath,
	pathExists,
	readTextFile,
	writeTextFile,
} from "@/platform/folders";
import { agentHomes, DEFAULT_ACCOUNT_ID } from "@/shared/lib/agents/accounts-store";

export type HandoffInput = {
	agentId: string;
	sessionId: string;
	projectPath: string;
	fromAccountId: string;
	toAccountId: string;
	toAgentId: string;
};
export type HandoffResult =
	| { method: "transcript"; agentId: string; sessionId: string; accountId: string }
	| { method: "brief"; agentId: string; accountId: string; prompt: string };

type Turn = { role: string; text: string };

function brief(raw: string, codex: boolean) {
	const turns: Turn[] = [];
	const events: Turn[] = [];
	for (const line of raw.split("\n")) {
		let record;
		try {
			record = JSON.parse(line);
		} catch {
			continue;
		}
		const message = codex ? record?.payload : record?.message;
		if (!message) continue;
		if (codex && record.type === "event_msg") {
			const role = message.type === "user_message" ? "user" : message.type === "agent_message" ? "assistant" : null;
			if (role && typeof message.message === "string" && message.message.trim())
				events.push({ role, text: message.message });
			continue;
		}
		if (codex && (record.type !== "response_item" || message.type !== "message")) continue;
		if (!codex && record.isMeta) continue;
		const role = codex ? message.role : record.type;
		if (role !== "user" && role !== "assistant") continue;
		const content: unknown = message.content;
		const text = (
			typeof content === "string"
				? content
				: Array.isArray(content)
					? content
							.filter(
								(block) =>
									["text", "input_text", "output_text"].includes(block?.type) && typeof block.text === "string",
							)
							.map((block) => block.text)
							.join("\n")
					: ""
		).trim();
		if (text && !(codex && /^(# AGENTS\.md instructions|<environment_context>|<permissions instructions>)/.test(text)))
			turns.push({ role, text });
	}
	const history = events.some((t) => t.role === "user") ? events : turns;
	const task = history.find((t) => t.role === "user");
	if (!task) throw new Error("No user request found in transcript");
	return redactTokens(
		`Continue this conversation.\n\nOriginal task:\n${task.text}\n\nRecent turns:\n${history
			.slice(-20)
			.map((t) => t.role + ": " + t.text)
			.join("\n\n")}`,
	);
}

async function copyTranscript(folder: string, name: string, raw: string) {
	const destination = folder + "/" + name;
	if (await pathExists(destination)) return false;
	await createFolder(folder);
	const temp = folder + "/." + crypto.randomUUID() + ".tmp";
	await writeTextFile(temp, raw);
	try {
		await movePath(temp, destination);
		return true;
	} catch (error) {
		await deletePath(temp);
		if (await pathExists(destination)) return false;
		throw error;
	}
}

export async function prepareHandoff(input: HandoffInput): Promise<HandoffResult> {
	const { agentId, sessionId, projectPath, fromAccountId, toAccountId, toAgentId } = input;
	if (!/^[\w-]+$/.test(sessionId) || !["claude", "codex"].includes(agentId)) throw new Error("Invalid agent session");
	const homes = await agentHomes(agentId);
	const source = homes.find((h) => h.accountId === fromAccountId);
	if (!source) throw new Error("Source account not found");
	const project = "/projects/" + projectPath.replace(/[^a-zA-Z0-9]/g, "-");
	const name = sessionId + ".jsonl";
	const path =
		agentId === "claude"
			? source.folder + project + "/" + name
			: (await listFolderTree(source.folder + "/sessions")).find(
					(entry) => entry.kind === "file" && (entry.path.endsWith("-" + name) || entry.path.endsWith("/" + name)),
				)?.path;
	const raw = path && (await readTextFile(path));
	if (!raw) throw new Error("Session transcript unavailable");
	const target = { agentId: toAgentId, accountId: toAccountId };
	if (agentId === "claude" && toAgentId === "claude" && toAccountId !== DEFAULT_ACCOUNT_ID) {
		const home = homes.find((h) => h.accountId === toAccountId);
		if (!home) throw new Error("Target account not found");
		if (await copyTranscript(home.folder + project, name, raw)) return { ...target, method: "transcript", sessionId };
	}
	return { ...target, method: "brief", prompt: brief(raw, agentId === "codex") };
}
