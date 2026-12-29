import { readTextFile, writeTextFile } from "@/platform/folders";
import { inTurn } from "@/shared/lib/in-turn";

import { agentHomes, DEFAULT_ACCOUNT_ID } from "./accounts-store";

export type FolderTrust = "trusted" | "untrusted" | "unknown";

interface ClaudeConfig {
	projects?: Record<string, { hasTrustDialogAccepted?: boolean } | undefined>;
}

function ancestors(path: string) {
	const parts = path.split("/").filter(Boolean);
	return parts.map((_, index) => `/${parts.slice(0, parts.length - index).join("/")}`);
}

async function claudeConfigFile(accountId: string) {
	const home = (await agentHomes("claude")).find((candidate) => candidate.accountId === accountId);
	if (!home) return null;
	// Default keeps its settings beside ~/.claude, not inside it.
	return accountId === DEFAULT_ACCOUNT_ID ? `${home.folder}.json` : `${home.folder}/.claude.json`;
}

const oneChangeAtATime = inTurn();

export function trustClaudeFolder(accountId: string, projectPath: string) {
	return oneChangeAtATime(async () => {
		const file = await claudeConfigFile(accountId);
		if (!file) throw new Error("No Claude settings for this account.");
		const raw = await readTextFile(file);
		const config = raw === null ? {} : (JSON.parse(raw) as ClaudeConfig);
		const projects = { ...config.projects };
		projects[projectPath] = { ...projects[projectPath], hasTrustDialogAccepted: true };
		await writeTextFile(file, JSON.stringify({ ...config, projects }, null, 2));
	});
}

export async function claudeFolderTrust(accountId: string, projectPath: string): Promise<FolderTrust> {
	const file = await claudeConfigFile(accountId);
	if (!file) return "unknown";
	try {
		const raw = await readTextFile(file);
		if (raw === null) return "untrusted";

		const { projects } = JSON.parse(raw) as ClaudeConfig;
		return ancestors(projectPath).some((path) => projects?.[path]?.hasTrustDialogAccepted === true)
			? "trusted"
			: "untrusted";
	} catch {
		return "unknown";
	}
}
