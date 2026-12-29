import { environmentVariable } from "@/platform/exec";
import { appDataPath, readTextFile } from "@/platform/folders";

import { DEFAULT_ACCOUNT_ID } from "./accounts-store";

export interface AccountIdentity {
	email: string | null;
	/** The plan Codex reports, or the organisation Claude is signed in under. */
	plan: string | null;
}

export type SignIn = "signed_in" | "signed_out" | "unknown";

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

function claudeSignedIn(data: Record<string, unknown>): boolean {
	const signedIn = data.oauthAccount as Record<string, unknown> | undefined;
	return text(signedIn?.emailAddress) !== null;
}

function codexSignedIn(data: Record<string, unknown>): boolean {
	const tokens = data.tokens as Record<string, unknown> | undefined;
	return text(tokens?.id_token) !== null || text(data.OPENAI_API_KEY) !== null;
}

interface IdentitySource {
	file: string;
	read: (raw: string | null) => AccountIdentity;
	signedIn: (data: Record<string, unknown>) => boolean;
}

const IDENTITY_FILE: Record<string, IdentitySource> = {
	claude: { file: ".claude.json", read: claudeIdentity, signedIn: claudeSignedIn },
	codex: { file: "auth.json", read: codexIdentity, signedIn: codexSignedIn },
};

async function identityPath(agentId: string, accountId: string, file: string): Promise<string> {
	if (accountId !== DEFAULT_ACCOUNT_ID) return `${await appDataPath()}/agent-accounts/${accountId}/${agentId}/${file}`;

	const home = (await environmentVariable("HOME")) ?? "";
	return `${home}${agentId === "codex" ? "/.codex" : ""}/${file}`;
}

export async function readAccountIdentity(agentId: string, accountId: string): Promise<AccountIdentity> {
	const source = IDENTITY_FILE[agentId];
	if (!source) return NOBODY;

	const path = await identityPath(agentId, accountId, source.file);

	try {
		return source.read(await readTextFile(path));
	} catch {
		return NOBODY;
	}
}

/** "signed_out" blocks a launch, so anything that cannot be judged is "unknown". */
export async function accountSignIn(agentId: string, accountId: string): Promise<SignIn> {
	const source = IDENTITY_FILE[agentId];
	if (!source) return "unknown";

	try {
		if (accountId === DEFAULT_ACCOUNT_ID && !(await environmentVariable("HOME"))) return "unknown";

		const raw = await readTextFile(await identityPath(agentId, accountId, source.file));
		if (raw === null) return "signed_out";

		const data = parseObject(raw);
		if (!data) return "unknown";
		return source.signedIn(data) ? "signed_in" : "signed_out";
	} catch {
		return "unknown";
	}
}
