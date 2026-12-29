import { workerOfPrompt } from "@/features/agents/lib/swarm/swarm-plan";
import { agentRunAccount, listAgents, onAgentDone, openAgentTerminal } from "@/platform/agents";
import { listAgentAccounts } from "@/shared/lib/agents/accounts-store";
import { listAccountSessions, type AccountSessionSummary } from "@/shared/lib/agents/agent-sessions";
import {
	conversationId,
	type ChatHost,
	type ConversationStatus,
	type ConversationSummary,
} from "@/shared/lib/agents/chat/contract";

import { openPort } from "./port";
import { beat, onBeat } from "./pulse";
import { enqueue } from "./queue";
import {
	failedConversations,
	markFresh,
	liveRuns,
	pickRunTranscript,
	READABLE_AGENTS,
	runFor,
	runRowId,
	turnOf,
	type LiveRun,
} from "./runs";
import { conversationRecords, readDraftText, writeDraftText, writeRecord, type ConversationRecord } from "./store";

const PAGE_SIZE = 30;
const EVERY_SESSION = Number.MAX_SAFE_INTEGER;
const HISTORY_TTL_MS = 5_000;

const projectPaths = new Map<string, string>();
const unseenDone = new Set<string>();
const flagged = new Set<string>();
const changeListeners = new Set<() => void>();
const histories = new Map<string, { at: number; sessions: Promise<AccountSessionSummary[]> }>();
let watchingDone = false;

function changed() {
	for (const listener of changeListeners) listener();
}

function watchDone() {
	if (watchingDone) return;
	watchingDone = true;

	onAgentDone(({ runId }) => {
		unseenDone.add(runId);
		histories.clear();
		void beat();
	});
}

function historyOf(projectPath: string) {
	let cached = histories.get(projectPath);
	if (!cached || Date.now() - cached.at > HISTORY_TTL_MS) {
		cached = { at: Date.now(), sessions: listAccountSessions(projectPath, EVERY_SESSION) };
		cached.sessions.catch(() => histories.delete(projectPath));
		histories.set(projectPath, cached);
	}
	return cached.sessions;
}

async function accountLabels() {
	const { accounts } = await listAgentAccounts();
	return new Map([["default", "Default"], ...accounts.map((account) => [account.id, account.label] as const)]);
}

interface Context {
	records: Map<string, ConversationRecord>;
	accounts: Map<string, string>;
	history: Map<string, AccountSessionSummary>;
}

async function contextOf(projectPath: string, runs: LiveRun[]): Promise<Context> {
	const [records, accounts, sessions] = await Promise.all([
		conversationRecords(),
		accountLabels(),
		historyOf(projectPath),
	]);
	const history = new Map(sessions.map((session) => [conversationId(session), session]));
	const untitled = runs.some(
		(run) => run.projectPath === projectPath && run.candidates?.some((key) => !history.has(conversationId(key))),
	);
	if (untitled) {
		histories.delete(projectPath);
		for (const session of await historyOf(projectPath)) history.set(conversationId(session), session);
	}
	return { records, accounts, history };
}

const candidatesOf = (run: LiveRun, history: Context["history"]) =>
	run.candidates?.map((candidate) => {
		const session = history.get(conversationId(candidate));
		return {
			agentId: candidate.agentId,
			accountId: candidate.accountId,
			sessionId: candidate.sessionId,
			title: session?.title ?? "",
			updatedAt: session?.updatedAt ?? candidate.updatedAt,
		};
	});

const isUnread = (record: ConversationRecord | undefined, updatedAt: number) =>
	!!record && record.seenAt > 0 && updatedAt > record.seenAt;

function runStatus(run: LiveRun, updatedAt: number, record?: ConversationRecord): ConversationStatus {
	const turn = turnOf(run);
	if (turn === "waiting") return "needs-you";
	if (turn === "working") return "working";
	return unseenDone.has(run.runId) || isUnread(record, updatedAt) ? "unread" : "idle";
}

function runSummary(run: LiveRun, { records, accounts, history }: Context): ConversationSummary {
	const transcript = run.key ? history.get(run.id) : undefined;
	const record = records.get(run.id);
	const updatedAt = transcript?.updatedAt ?? run.startedAt;

	return {
		id: run.id,
		previousId: run.previousId,
		key: run.key,
		candidates: candidatesOf(run, history),
		projectPath: run.projectPath,
		agentId: run.agentId,
		agentLabel: run.agentLabel,
		accountId: run.accountId,
		accountLabel: accounts.get(run.accountId) ?? run.accountId,
		title: record?.title || run.title || transcript?.title || run.agentLabel,
		status: runStatus(run, updatedAt, record),
		runId: run.runId,
		terminalOnly: !READABLE_AGENTS.includes(run.agentId),
		archived: record?.archived ?? false,
		updatedAt,
		swarm: run.swarm,
	};
}

function historySummary(
	session: AccountSessionSummary,
	projectPath: string,
	agentLabel: string,
	{ records, accounts }: Context,
): ConversationSummary {
	const key = { agentId: session.agentId, accountId: session.accountId, sessionId: session.sessionId };
	const id = conversationId(key);
	const record = records.get(id);
	const worker = workerOfPrompt(session.title);
	let status: ConversationStatus = isUnread(record, session.updatedAt) ? "unread" : "idle";
	if (failedConversations.has(id)) status = "failed";

	return {
		id,
		key,
		projectPath,
		agentId: session.agentId,
		agentLabel,
		accountId: session.accountId,
		accountLabel: accounts.get(session.accountId) ?? session.accountId,
		title: record?.title || worker?.name || session.title || agentLabel,
		workerOf: worker?.operation,
		status,
		terminalOnly: false,
		archived: record?.archived ?? false,
		updatedAt: session.updatedAt,
	};
}

const newestFirst = (a: { updatedAt: number; id: string }, b: { updatedAt: number; id: string }) =>
	b.updatedAt - a.updatedAt || a.id.localeCompare(b.id);

async function allConversations(projectPath: string) {
	const [runs, agents] = await Promise.all([liveRuns(), listAgents()]);
	const context = await contextOf(projectPath, runs);
	const running = runs.filter((run) => run.projectPath === projectPath).map((run) => runSummary(run, context));
	const shown = new Set(running.map((summary) => summary.id));
	const past = [...context.history]
		.filter(([id]) => !shown.has(id))
		.map(([, session]) =>
			historySummary(
				session,
				projectPath,
				agents.find((agent) => agent.id === session.agentId)?.label ?? session.agentId,
				context,
			),
		);

	const conversations = [...running, ...past];
	for (const { id, status } of conversations) {
		projectPaths.set(id, projectPath);
		if (status === "unread" || status === "failed") flagged.add(id);
	}
	return conversations;
}

/** Running and failed rows are never paged, so "Needs you" can rely on the first page. */
const isPinned = (conversation: ConversationSummary) => !!conversation.runId || conversation.status === "failed";

const BEFORE_HISTORY = { updatedAt: Number.MAX_SAFE_INTEGER, id: "" };

const NO_CONTEXT: Context = { records: new Map(), accounts: new Map(), history: new Map() };

async function summaryOfRun(runId: string, projectPath: string) {
	const runs = await liveRuns();
	// The agent already runs, so a failed listing must not read as a failed start.
	const context = await contextOf(projectPath, runs).catch(() => NO_CONTEXT);
	const run = runs.find((candidate) => candidate.runId === runId);
	if (!run) throw new Error("The session ended before it could be opened.");

	projectPaths.set(run.id, projectPath);
	return runSummary(run, context);
}

const resuming = new Map<string, Promise<ConversationSummary>>();

async function resume(conversation: ConversationSummary) {
	const { key, projectPath, swarm } = conversation;
	const runs = await liveRuns();
	const running = runFor(runs, conversation.id);
	if (running) return summaryOfRun(running.runId, running.projectPath);

	if (swarm) throw new Error("Swarm sessions are resumed from Monitor.");
	if (!key) throw new Error("This conversation can't be resumed.");

	failedConversations.delete(conversation.id);

	const { runId } = await openAgentTerminal(key.agentId, projectPath, 120, 30, key.sessionId, false, key.accountId);
	histories.delete(projectPath);
	const summary = await summaryOfRun(runId, projectPath);
	void beat();
	return summary;
}

async function write(
	key: Parameters<ChatHost["markSeen"]>[0],
	column: Parameters<typeof writeRecord>[2],
	value: string | number,
) {
	await writeRecord(key, projectPaths.get(conversationId(key)) ?? "", column, value);
}

const recordOf = async (key: Parameters<ChatHost["markSeen"]>[0]) =>
	(await conversationRecords()).get(conversationId(key));

let signature: string | null = null;
let stopWatching: (() => void) | null = null;

function announceDifferences(runs: LiveRun[]) {
	const next = JSON.stringify(
		runs.map((run) => [
			run.id,
			run.runId,
			run.title,
			run.swarm,
			turnOf(run),
			unseenDone.has(run.runId),
			run.candidates?.map(conversationId),
		]),
	);
	const differs = signature !== null && next !== signature;
	signature = next;
	if (!differs) return;

	histories.clear();
	changed();
}

export const chatHost: ChatHost = {
	async listConversations({ projectPath, search, archived = false, cursor }) {
		watchDone();
		const wanted = search?.trim().toLowerCase();
		const after = cursor ? (JSON.parse(cursor) as { updatedAt: number; id: string }) : null;
		const matching = (await allConversations(projectPath)).filter(
			(conversation) =>
				conversation.archived === archived &&
				(!wanted || [conversation.title, conversation.workerOf].some((text) => text?.toLowerCase().includes(wanted))),
		);
		const pinned = after ? [] : matching.filter(isPinned).sort(newestFirst);
		const rest = matching
			.filter((conversation) => !isPinned(conversation) && (!after || newestFirst(after, conversation) < 0))
			.sort(newestFirst);
		const page = rest.slice(0, Math.max(0, PAGE_SIZE - pinned.length));
		const last = page.at(-1) ?? BEFORE_HISTORY;

		return {
			conversations: [...pinned, ...page],
			nextCursor: rest.length > page.length ? JSON.stringify({ updatedAt: last.updatedAt, id: last.id }) : undefined,
		};
	},

	onConversationsChanged(listener) {
		watchDone();
		changeListeners.add(listener);
		if (!stopWatching) {
			signature = null;
			stopWatching = onBeat(announceDifferences);
			void beat();
		}

		return () => {
			changeListeners.delete(listener);
			if (changeListeners.size) return;
			stopWatching?.();
			stopWatching = null;
		};
	},

	openConversation(conversation) {
		watchDone();
		projectPaths.set(conversation.id, conversation.projectPath);
		return openPort(conversation);
	},

	async pickTranscript(runId, key) {
		await pickRunTranscript(runId, key);
		await beat();
	},

	async startConversation({ projectPath, agentId, accountId, firstMessage }) {
		if (!READABLE_AGENTS.includes(agentId)) throw new Error("This agent only works in its terminal.");
		watchDone();

		const { runId } = await openAgentTerminal(agentId, projectPath, 120, 30, undefined, false, accountId);
		markFresh(runId);
		histories.delete(projectPath);

		const runs = await liveRuns();
		const run = runs.find((candidate) => candidate.runId === runId);
		if (firstMessage.trim()) await enqueue(run?.id ?? runRowId(runId), firstMessage, runs);
		const summary = await summaryOfRun(runId, projectPath);
		void beat();
		return { ...summary, accountId: (await agentRunAccount(runId)) ?? summary.accountId };
	},

	resumeConversation(conversation) {
		watchDone();
		let pending = resuming.get(conversation.id);
		if (!pending) {
			pending = resume(conversation).finally(() => resuming.delete(conversation.id));
			resuming.set(conversation.id, pending);
		}
		return pending;
	},

	async renameConversation(key, title) {
		if (((await recordOf(key))?.title ?? "") === title.trim()) return;
		await write(key, "title", title.trim());
		changed();
	},

	async setArchived(key, archived) {
		if (((await recordOf(key))?.archived ?? false) === archived) return;
		await write(key, "archived", archived ? 1 : 0);
		changed();
	},

	async markSeen(key) {
		const id = conversationId(key);
		let cleared = flagged.delete(id);
		for (const run of await liveRuns()) if (run.id === id) cleared = unseenDone.delete(run.runId) || cleared;
		cleared = failedConversations.delete(id) || cleared;
		await write(key, "seen_at", Date.now());
		if (cleared) changed();
	},

	readDraft: readDraftText,
	saveDraft: writeDraftText,
};
