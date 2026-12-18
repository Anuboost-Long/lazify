import { readTextFile } from "@/platform/folders";

import { agentHomes, DEFAULT_ACCOUNT_ID } from "./accounts-store";

export type FolderTrust = "trusted" | "untrusted" | "unknown";

interface ClaudeConfig {
	projects?: Record<string, { hasTrustDialogAccepted?: boolean } | undefined>;
}

function ancestors(path: string) {
	const parts = path.split("/").filter(Boolean);
	return parts.map((_, index) => `/${parts.slice(0, parts.length - index).join("/")}`);
}

export async function claudeFolderTrust(accountId: string, projectPath: string): Promise<FolderTrust> {
	const home = (await agentHomes("claude")).find((candidate) => candidate.accountId === accountId);
	if (!home) return "unknown";

	// Default keeps its settings beside ~/.claude, not inside it.
	const file = accountId === DEFAULT_ACCOUNT_ID ? `${home.folder}.json` : `${home.folder}/.claude.json`;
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
