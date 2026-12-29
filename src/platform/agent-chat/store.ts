import { database } from "@/platform/database";
import { conversationId, type ConversationKey, type QueuedMessage } from "@/shared/lib/agents/chat/contract";

export interface ConversationRecord {
	title: string;
	archived: boolean;
	seenAt: number;
}

interface RecordRow {
	agent_id: string;
	account_id: string;
	session_id: string;
	title: string;
	archived: number;
	seen_at: number;
}

interface DraftRow {
	text: string;
	queue: string;
}

const KEY_COLUMNS = "agent_id, account_id, session_id";
const keyValues = (key: ConversationKey) => [key.agentId, key.accountId, key.sessionId];
const keyOf = (row: { agent_id: string; account_id: string; session_id: string }): ConversationKey => ({
	agentId: row.agent_id,
	accountId: row.account_id,
	sessionId: row.session_id,
});

export async function conversationRecords(): Promise<Map<string, ConversationRecord>> {
	const rows = await (await database()).query<RecordRow>("SELECT * FROM agent_conversations");

	return new Map(
		rows.map((row) => [
			conversationId(keyOf(row)),
			{ title: row.title, archived: row.archived === 1, seenAt: row.seen_at },
		]),
	);
}

export async function writeRecord(
	key: ConversationKey,
	projectPath: string,
	column: "title" | "archived" | "seen_at",
	value: string | number,
) {
	await (
		await database()
	).execute(
		`INSERT INTO agent_conversations (${KEY_COLUMNS}, project_path, ${column}) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (${KEY_COLUMNS}) DO UPDATE SET ${column} = excluded.${column}`,
		[...keyValues(key), projectPath, value],
	);
}

const DROP_EMPTY_DRAFT = "DELETE FROM agent_conversation_drafts WHERE id = ? AND text = '' AND queue = '[]'";

async function writeDraftColumn(id: string, column: "text" | "queue", value: string) {
	const db = await database();
	await db.execute(
		`INSERT INTO agent_conversation_drafts (id, ${column}) VALUES (?, ?)
		ON CONFLICT (id) DO UPDATE SET ${column} = excluded.${column}`,
		[id, value],
	);
	await db.execute(DROP_EMPTY_DRAFT, [id]);
}

async function draftRow(id: string): Promise<DraftRow | undefined> {
	const rows = await (
		await database()
	).query<DraftRow>("SELECT text, queue FROM agent_conversation_drafts WHERE id = ?", [id]);
	return rows[0];
}

function parseQueue(raw: string | undefined): QueuedMessage[] {
	try {
		const value: unknown = JSON.parse(raw ?? "[]");
		if (!Array.isArray(value)) return [];

		return value.filter(
			(entry): entry is QueuedMessage => typeof entry?.id === "string" && typeof entry?.text === "string",
		);
	} catch {
		return [];
	}
}

export const readDraftText = async (id: string) => (await draftRow(id))?.text ?? "";
export const writeDraftText = (id: string, text: string) => writeDraftColumn(id, "text", text);
export const readStoredQueue = async (id: string) => parseQueue((await draftRow(id))?.queue);
export const writeStoredQueue = (id: string, queue: readonly QueuedMessage[]) =>
	writeDraftColumn(id, "queue", JSON.stringify(queue));

let moving: Promise<unknown> = Promise.resolve();

/** One at a time: transactions can't overlap on one connection. */
export function moveDraft(from: string, to: string) {
	const next = moving.then(() => move(from, to));
	moving = next.catch(() => undefined);
	return next;
}

async function move(from: string, to: string) {
	await (
		await database()
	).transaction(async (tx) => {
		const select = "SELECT text, queue FROM agent_conversation_drafts WHERE id = ?";
		const [source] = await tx.query<DraftRow>(select, [from]);
		if (!source) return;

		const [target] = await tx.query<DraftRow>(select, [to]);
		const queue = [...parseQueue(target?.queue), ...parseQueue(source.queue)];
		await tx.execute("INSERT OR REPLACE INTO agent_conversation_drafts (id, text, queue) VALUES (?, ?, ?)", [
			to,
			target?.text || source.text,
			JSON.stringify(queue),
		]);
		await tx.execute("DELETE FROM agent_conversation_drafts WHERE id = ?", [from]);
	});
}

export async function storedPicks(): Promise<Map<string, ConversationKey>> {
	const rows = await (
		await database()
	).query<{
		run_id: string;
		agent_id: string;
		account_id: string;
		session_id: string;
	}>("SELECT * FROM agent_run_transcripts");

	return new Map(rows.map((row) => [row.run_id, keyOf(row)]));
}

export async function savePick(runId: string, key: ConversationKey) {
	await (
		await database()
	).execute(`INSERT OR REPLACE INTO agent_run_transcripts (run_id, ${KEY_COLUMNS}) VALUES (?, ?, ?, ?)`, [
		runId,
		...keyValues(key),
	]);
}

export async function forgetPick(runId: string) {
	await (await database()).execute("DELETE FROM agent_run_transcripts WHERE run_id = ?", [runId]);
}
