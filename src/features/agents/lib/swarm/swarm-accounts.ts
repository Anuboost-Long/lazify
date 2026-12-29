import type { SignIn } from "@/shared/lib/agents/account-identity";
import { claudeFolderTrust } from "@/shared/lib/agents/folder-trust";

import { Refusal, type SwarmHost } from "./swarm-tools";

export interface SwarmAccount {
	id: string;
	label: string;
	active?: boolean;
	/** Keyed by agent id. */
	signIn?: Record<string, SignIn>;
}

function namedAccount(accounts: SwarmAccount[], requested: string, projectPath?: string) {
	const wanted = requested.trim().toLowerCase();
	const found =
		accounts.find((account) => account.id.toLowerCase() === wanted) ??
		accounts.find((account) => account.label.toLowerCase() === wanted);
	if (found) return found;
	const known = accounts.map((account) => account.label).join(", ");
	const choices = known ? `Available: ${known}.` : "No named accounts are set up.";
	throw new Refusal(`"${requested}" isn't an account Lazify knows. ${choices}`, projectPath);
}

/** The account a session of this agent would run under: the named one, else the active one. */
export async function resolveAccount(
	host: SwarmHost,
	agentId: string,
	requested?: string,
	projectPath?: string,
): Promise<SwarmAccount | undefined> {
	const accounts = (await host.accounts?.()) ?? [];
	const account =
		requested === undefined
			? accounts.find((candidate) => candidate.active)
			: namedAccount(accounts, requested, projectPath);
	if (account?.signIn?.[agentId] === "signed_out") {
		const signedIn = accounts
			.filter((candidate) => candidate.signIn?.[agentId] === "signed_in")
			.map((candidate) => candidate.label)
			.join(", ");
		const next = signedIn ? `Signed in for ${agentId}: ${signedIn}.` : `Ask the user to sign in to ${agentId} first.`;
		throw new Refusal(`Account "${account.label}" isn't signed in for ${agentId}. ${next}`, projectPath);
	}
	return account;
}

/** Refuses a session that would open on Claude's trust question, where a typed prompt's Return could answer it. */
export async function requireTrustedFolder(
	agentId: string,
	account: SwarmAccount | undefined,
	{ projectPath, projectName }: { projectPath: string; projectName: string },
) {
	if (agentId !== "claude" || !account) return;
	if ((await claudeFolderTrust(account.id, projectPath).catch(() => "unknown")) !== "untrusted") return;
	throw new Refusal(
		`Account "${account.label}" hasn't trusted this folder in Claude yet. Nothing was started. Ask the user to open Claude in ${projectName} once under that account and answer its trust question, or choose another account.`,
		projectPath,
	);
}
