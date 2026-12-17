import { environmentVariable } from "@/platform/exec";
import { appDataPath, readTextFile } from "@/platform/folders";

import { DEFAULT_ACCOUNT_ID } from "./accounts-store";

export interface AccountIdentity {
	email: string | null;
	/** The plan Codex reports, or the organisation Claude is signed in under. */
	plan: string | null;
}

const NOBODY: AccountIdentity = { email: null, plan: null };

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

function parseObject(raw: string | null): Record<string, unknown> | null {
	if (!raw) return null;
	try {
		const value: unknown = JSON.parse(raw);
		return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

function claimsOf(token: unknown): Record<string, unknown> | null {
	const payload = typeof token === "string" ? token.split(".")[1] : undefined;
	if (!payload) return null;
	try {
		const bytes = Uint8Array.from(atob(payload.replaceAll("-", "+").replaceAll("_", "/")), (char) =>
			char.charCodeAt(0),
		);
		return parseObject(new TextDecoder().decode(bytes));
	} catch {
		return null;
	}
}

/** Claude keeps who is signed in beside its settings, apart from any token. */
function claudeIdentity(raw: string | null): AccountIdentity {
	const signedIn = parseObject(raw)?.oauthAccount as Record<string, unknown> | undefined;
	return { email: text(signedIn?.emailAddress), plan: text(signedIn?.organizationName) };
}

/**
 * Codex records who is signed in only inside its sign-in token. Only the `email`
 * and plan claims are read out of it; nothing else from the file is kept or logged.
 */
function codexIdentity(raw: string | null): AccountIdentity {
	const tokens = parseObject(raw)?.tokens as Record<string, unknown> | undefined;
	const claims = claimsOf(tokens?.id_token);
	const auth = claims?.["https://api.openai.com/auth"] as Record<string, unknown> | undefined;
	return { email: text(claims?.email), plan: text(auth?.chatgpt_plan_type) };
}

const IDENTITY_FILE: Record<string, { file: string; read: (raw: string | null) => AccountIdentity }> = {
	claude: { file: ".claude.json", read: claudeIdentity },
	codex: { file: "auth.json", read: codexIdentity },
};

export async function readAccountIdentity(agentId: string, accountId: string): Promise<AccountIdentity> {
	const source = IDENTITY_FILE[agentId];
	if (!source) return NOBODY;

	const folder =
		accountId === DEFAULT_ACCOUNT_ID
			? ((await environmentVariable("HOME")) ?? "") + (agentId === "codex" ? "/.codex" : "")
			: `${await appDataPath()}/agent-accounts/${accountId}/${agentId}`;

	try {
		return source.read(await readTextFile(`${folder}/${source.file}`));
	} catch {
		return NOBODY;
	}
}
