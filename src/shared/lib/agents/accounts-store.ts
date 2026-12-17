import { environmentVariable } from "@/platform/exec";
import { appDataPath, createFolder, readTextFile, writeTextFile } from "@/platform/folders";

export const DEFAULT_ACCOUNT_ID = "default";

export interface AgentAccount {
	id: string;
	label: string;
}

interface AccountsFile {
	accounts: AgentAccount[];
	activeId: string;
}

const CONFIG_DIR_VARIABLE: Record<string, string> = {
	claude: "CLAUDE_CONFIG_DIR",
	codex: "CODEX_HOME",
};

const HOME_FOLDER: Record<string, string> = {
	claude: ".claude",
	codex: ".codex",
};

export interface AgentHome {
	accountId: string;
	folder: string;
}

const storeFilePath = async () => `${await appDataPath()}/agent-accounts.json`;

const slug = (label: string) =>
	label
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

async function read(): Promise<AccountsFile> {
	try {
		const parsed = JSON.parse((await readTextFile(await storeFilePath())) ?? "") as Partial<AccountsFile>;
		const accounts = Array.isArray(parsed.accounts) ? parsed.accounts : [];
		const activeId = accounts.some((account) => account.id === parsed.activeId) ? parsed.activeId : DEFAULT_ACCOUNT_ID;

		return { accounts, activeId: activeId ?? DEFAULT_ACCOUNT_ID };
	} catch {
		return { accounts: [], activeId: DEFAULT_ACCOUNT_ID };
	}
}

async function write(file: AccountsFile): Promise<void> {
	await writeTextFile(await storeFilePath(), JSON.stringify(file, null, 2));
}

export async function listAgentAccounts(): Promise<{ accounts: AgentAccount[]; activeId: string }> {
	return read();
}

export async function setActiveAgentAccount(accountId: string): Promise<void> {
	const file = await read();
	await write({
		...file,
		activeId: file.accounts.some((account) => account.id === accountId) ? accountId : DEFAULT_ACCOUNT_ID,
	});
}

export async function addAgentAccount(label: string): Promise<AgentAccount> {
	const file = await read();
	const taken = new Set([DEFAULT_ACCOUNT_ID, ...file.accounts.map((account) => account.id)]);
	const base = slug(label) || "account";

	let id = base;
	let suffix = 2;
	while (taken.has(id)) {
		id = `${base}-${String(suffix)}`;
		suffix += 1;
	}

	const account = { id, label: label.trim() };
	await write({ accounts: [...file.accounts, account], activeId: id });

	return account;
}

export async function renameAgentAccount(accountId: string, label: string): Promise<void> {
	const name = label.trim();
	if (!name) return;

	const file = await read();
	await write({
		...file,
		accounts: file.accounts.map((account) => (account.id === accountId ? { ...account, label: name } : account)),
	});
}

export async function removeAgentAccount(accountId: string): Promise<void> {
	const file = await read();
	await write({
		accounts: file.accounts.filter((account) => account.id !== accountId),
		activeId: file.activeId === accountId ? DEFAULT_ACCOUNT_ID : file.activeId,
	});
}

const accountFolder = async (agentId: string, accountId: string) =>
	`${await appDataPath()}/agent-accounts/${accountId}/${agentId}`;

/**
 * The environment that points an agent at an account's own config folder.
 * Default, and agents with no config-folder variable, get nothing, so they
 * keep using the agent's own home folder.
 */
export async function accountEnvFor(agentId: string, accountId: string): Promise<Record<string, string>> {
	const variable = CONFIG_DIR_VARIABLE[agentId];
	if (!variable || accountId === DEFAULT_ACCOUNT_ID) return {};

	const folder = await accountFolder(agentId, accountId);
	await createFolder(folder);

	return { [variable]: folder };
}

/**
 * Every folder an agent keeps its transcripts and stats in: its own home folder
 * for Default, then one per account. Nothing is created, so a folder may not
 * exist yet.
 */
export async function agentHomes(agentId: string): Promise<AgentHome[]> {
	const homeFolder = HOME_FOLDER[agentId];
	if (!homeFolder) return [];

	const home = (await environmentVariable("HOME")) ?? "";
	const { accounts } = await read();

	return [
		{ accountId: DEFAULT_ACCOUNT_ID, folder: `${home}/${homeFolder}` },
		...(await Promise.all(
			accounts.map(async ({ id }) => ({ accountId: id, folder: await accountFolder(agentId, id) })),
		)),
	];
}
