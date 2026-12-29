import { loadWallLayout, type MonitorWallLayout } from "@/features/agents/hooks/monitor-session-registry";
import { agentTurn, isAgentRun, isHiddenRun } from "@/platform/agents";
import { listFolderTree, readFileSlice, readTextFile } from "@/platform/folders";
import { onScriptStatus, onSessionKilled } from "@/platform/scripts";
import { listPtySessions, ptySessionTags, type PtySessionInfo } from "@/platform/terminal";
import { agentHomes, DEFAULT_ACCOUNT_ID } from "@/shared/lib/agents/accounts-store";
import { conversationId, type ConversationKey, type ConversationSummary } from "@/shared/lib/agents/chat/contract";

import { forgetPick, moveDraft, savePick, storedPicks } from "./store";
import { transcriptOf } from "./transcripts";

export type Turn = ReturnType<typeof agentTurn>;

export interface LiveRun {
	runId: string;
	/** The conversation id of the row, `run:<runId>` while the transcript is unknown. */
	id: string;
	previousId?: string;
	key: ConversationKey | null;
	candidates?: PossibleTranscript[];
	/** True when `key` is proven to be what the terminal holds now. */
	certain: boolean;
	/** What the agent itself records about its turn, when it does. */
	recordedTurn?: Turn;
	agentId: string;
	agentLabel: string;
	accountId: string;
	projectPath: string;
	startedAt: number;
	title?: string;
	swarm?: NonNullable<ConversationSummary["swarm"]>;
}

export type PossibleTranscript = ConversationKey & { updatedAt: number };

export const READABLE_AGENTS = ["claude", "codex"];

export const runRowId = (runId: string) => `run:${runId}`;

const START_SLACK_MS = 5_000;
const META_CHUNK_BYTES = 64 * 1024;
const META_LIMIT_BYTES = 4 * 1024 * 1024;

/** Runs started from chat that haven't taken their first message, so there is no other conversation they could hold. */
export const freshRuns = new Set<string>();
export const endedRuns = new Set<string>();
export const markFresh = (runId: string) => freshRuns.add(runId);
export const failedConversations = new Map<string, string>();

const lastIds = new Map<string, string>();
const unkeyed = new Set<string>();
const movedDrafts = new Map<string, Promise<void>>();
const pickedAt = new Map<string, number>();
const exitListeners = new Set<(runId: string) => void>();
const moveListeners = new Set<(from: string, to: string) => Promise<void>>();

export const onRunExit = (listener: (runId: string) => void) => exitListeners.add(listener);
export const onRunKeyed = (listener: (from: string, to: string) => Promise<void>) => moveListeners.add(listener);

let watchingExits = false;

function ended(runId: string) {
	if (endedRuns.has(runId)) return;

	endedRuns.add(runId);
	freshRuns.delete(runId);
	pickedAt.delete(runId);
	void forgetPick(runId).catch(() => undefined);
	for (const listener of exitListeners) listener(runId);
}

function watchExits() {
	if (watchingExits) return;
	watchingExits = true;

	onScriptStatus(({ runId, status, exitCode }) => {
		if (status === "running") return;
		const id = lastIds.get(runId);
		if (id && exitCode) failedConversations.set(id, `The agent exited with code ${exitCode}.`);
		ended(runId);
	});
	onSessionKilled(({ runId }) => ended(runId));
}

function parseRecord(line: string): Record<string, unknown> | null {
	try {
		const value: unknown = JSON.parse(line);
		return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

const CLAUDE_TURNS = new Map<unknown, Turn>([
	["busy", "working"],
	["idle", "idle"],
	["waiting", "waiting"],
]);

/** What the Claude process says it holds and does now; it rewrites this file on `/clear`, resume and every turn. */
async function claudeProcess(session: PtySessionInfo, accountId: string) {
	const home = (await agentHomes("claude")).find((candidate) => candidate.accountId === accountId);
	if (!home) return null;

	const raw = await readTextFile(`${home.folder}/sessions/${session.pid}.json`).catch(() => null);
	const record = raw === null ? null : parseRecord(raw);
	if (record?.pid !== session.pid || record.cwd !== session.projectPath) return null;
	const writtenAt = Number(record.startedAt) || 0;
	if (writtenAt < Date.parse(session.startedAt) - START_SLACK_MS) return null;

	return typeof record.sessionId === "string"
		? { sessionId: record.sessionId, turn: CLAUDE_TURNS.get(record.status) }
		: null;
}

interface Rollout {
	sessionId: string;
	cwd: string;
	updatedAt: number;
}

const rolloutMeta = new Map<string, { sessionId: string; cwd: string } | null>();

async function firstLine(path: string, offset = 0, head = "", decoder = new TextDecoder()): Promise<string | null> {
	if (offset >= META_LIMIT_BYTES) return null;

	const chunk = await readFileSlice(path, offset, META_CHUNK_BYTES);
	if (chunk.length === 0) return null;

	const text = head + decoder.decode(chunk, { stream: true });
	const end = text.indexOf("\n");
	return end >= 0 ? text.slice(0, end) : firstLine(path, offset + META_CHUNK_BYTES, text, decoder);
}

async function metaOf(path: string) {
	const cached = rolloutMeta.get(path);
	if (cached !== undefined) return cached;

	const line = await firstLine(path).catch(() => null);
	if (line === null) return null;

	const record = parseRecord(line);
	const payload = (record?.payload ?? {}) as { id?: unknown; cwd?: unknown; source?: unknown };
	const subagent = typeof payload.source === "object" && payload.source !== null && "subagent" in payload.source;
	const meta =
		record?.type === "session_meta" && typeof payload.id === "string" && typeof payload.cwd === "string" && !subagent
			? { sessionId: payload.id, cwd: payload.cwd }
			: null;
	rolloutMeta.set(path, meta);
	return meta;
}

async function codexRollouts(accountId: string, since: number): Promise<Rollout[]> {
	const home = (await agentHomes("codex")).find((candidate) => candidate.accountId === accountId);
	if (!home) return [];

	const files = await listFolderTree(`${home.folder}/sessions`).catch(() => []);
	const found = await Promise.all(
		files
			.filter((file) => file.kind === "file" && file.path.endsWith(".jsonl") && file.modifiedMs >= since)
			.map(async (file) => {
				const meta = await metaOf(file.path);
				return meta ? { ...meta, updatedAt: file.modifiedMs } : null;
			}),
	);
	return found.filter((rollout) => rollout !== null);
}

interface Identity {
	key: ConversationKey | null;
	candidates?: PossibleTranscript[];
	certain: boolean;
	recordedTurn?: Turn;
}

interface CodexRun {
	runId: string;
	accountId: string;
	projectPath: string;
	startedAt: number;
	tagged?: string;
	picked?: string;
}

const codexKey = (accountId: string, sessionId: string): ConversationKey => ({
	agentId: "codex",
	accountId,
	sessionId,
});

/** Every rollout each run in one project and account could be holding, newest first. */
function possibleRollouts(group: CodexRun[], updated: Map<string, number>) {
	return new Map(
		group.map((run) => {
			const claimed = new Set(group.flatMap((other) => (other === run ? [] : [other.tagged, other.picked])));
			const recent = [...updated]
				.filter(([id, updatedAt]) => updatedAt >= run.startedAt - START_SLACK_MS && !claimed.has(id))
				.map(([id]) => id);
			const own = [...new Set([...recent, ...(run.tagged ? [run.tagged] : [])])];
			return [run, own.sort((a, b) => (updated.get(b) ?? 0) - (updated.get(a) ?? 0))];
		}),
	);
}

function provenRollout(run: CodexRun, possible: Map<CodexRun, string[]>, updated: Map<string, number>) {
	const ids = possible.get(run)!;

	if (run.picked) {
		const settled = Math.max(updated.get(run.picked) ?? 0, pickedAt.get(run.runId) ?? 0);
		if (ids.every((id) => id === run.picked || (updated.get(id) ?? 0) <= settled)) return run.picked;
	}
	if (ids.length !== 1) return undefined;

	const [only] = ids;
	const contested = [...possible].some(([other, theirs]) => {
		if (other === run || other.startedAt - START_SLACK_MS > (updated.get(only) ?? 0)) return false;
		return theirs.length !== 1 || theirs[0] === only;
	});
	return contested ? undefined : only;
}

async function identifyCodexGroup(group: CodexRun[]): Promise<[string, Identity][]> {
	const { accountId, projectPath } = group[0];
	const since = Math.min(...group.map((run) => run.startedAt)) - START_SLACK_MS;
	const rollouts = (await codexRollouts(accountId, since)).filter((rollout) => rollout.cwd === projectPath);
	const updated = new Map(rollouts.map((rollout) => [rollout.sessionId, rollout.updatedAt]));
	const possible = possibleRollouts(group, updated);

	return group.map((run) => {
		const chosen = provenRollout(run, possible, updated);
		if (chosen) return [run.runId, { key: codexKey(accountId, chosen), certain: true }];

		const candidates = possible
			.get(run)!
			.map((id) => ({ ...codexKey(accountId, id), updatedAt: updated.get(id) ?? 0 }));
		return [run.runId, { key: null, candidates: candidates.length ? candidates : undefined, certain: false }];
	});
}

async function codexIdentities(runs: CodexRun[]): Promise<Map<string, Identity>> {
	const groups = new Map<string, CodexRun[]>();
	for (const run of runs) {
		const group = `${run.accountId}\n${run.projectPath}`;
		groups.set(group, [...(groups.get(group) ?? []), run]);
	}
	const identified = await Promise.all([...groups.values()].map(identifyCodexGroup));
	return new Map(identified.flat());
}

async function identify(sessions: PtySessionInfo[], tags: Map<string, Record<string, string>>) {
	const picks = await storedPicks();
	if (sessions.length)
		for (const runId of picks.keys())
			if (!sessions.some((session) => session.runId === runId)) void forgetPick(runId).catch(() => undefined);

	const accountOf = (runId: string) => tags.get(runId)?.accountId ?? DEFAULT_ACCOUNT_ID;
	const identities = await codexIdentities(
		sessions
			.filter((session) => tags.get(session.runId)?.agentId === "codex")
			.map((session) => ({
				runId: session.runId,
				accountId: accountOf(session.runId),
				projectPath: session.projectPath,
				startedAt: Date.parse(session.startedAt),
				tagged: session.sessionId,
				picked: picks.get(session.runId)?.sessionId,
			})),
	);

	const claude = sessions.filter((session) => tags.get(session.runId)?.agentId === "claude");
	await Promise.all(
		claude.map(async (session) => {
			const accountId = accountOf(session.runId);
			const current = await claudeProcess(session, accountId);
			const sessionId = current?.sessionId ?? session.sessionId;
			identities.set(session.runId, {
				key: sessionId ? { agentId: "claude", accountId, sessionId } : null,
				certain: current !== null,
				recordedTurn: current?.turn,
			});
		}),
	);
	return identities;
}

async function chatSessions() {
	const [all, tags] = await Promise.all([listPtySessions(), ptySessionTags()]);
	const agents = all.filter((session) => {
		const tag = tags.get(session.runId);
		return tag?.kind === "agent" && !tag.assistant && tag.hidden !== "true" && !endedRuns.has(session.runId);
	});
	if (agents.length) await isAgentRun(agents[0].runId);
	const hidden = await Promise.all(agents.map((session) => isHiddenRun(session.runId)));
	return { sessions: agents.filter((_session, index) => !hidden[index]), tags };
}

async function moveRunRow(runId: string, id: string) {
	await moveDraft(runRowId(runId), id);
	await Promise.all([...moveListeners].map((listener) => listener(runRowId(runId), id)));
}

/** Everyone waits for the same move, so nobody reads the new row while it is half moved. */
async function carryOverRunRow(runId: string, id: string) {
	let move = movedDrafts.get(runId);
	if (!move) {
		move = moveRunRow(runId, id);
		movedDrafts.set(runId, move);
		move.catch(() => movedDrafts.delete(runId));
	}
	await move;
}

function swarmOf(layout: MonitorWallLayout, runId: string): ConversationSummary["swarm"] {
	const ref = layout.refs[runId];
	const workspace = ref?.workspaceId ? layout.workspaces?.[ref.workspaceId] : undefined;
	return ref?.swarmRole && workspace
		? { workspaceId: workspace.id, name: workspace.name, role: ref.swarmRole }
		: undefined;
}

/** An unfinished turn in the file proves nothing: Codex leaves one behind when it is closed mid-turn. */
async function codexTurn(key: ConversationKey, projectPath: string): Promise<Turn | undefined> {
	const transcript = await transcriptOf(key, projectPath);
	await transcript?.refresh();
	return transcript?.reader.lastTurnEnded ? "idle" : undefined;
}

export const turnOf = (run: LiveRun): Turn => run.recordedTurn ?? agentTurn(run.runId);

export async function liveRuns(): Promise<LiveRun[]> {
	watchExits();
	const { sessions, tags } = await chatSessions();
	const identities = await identify(sessions, tags);
	const layout = loadWallLayout();

	return Promise.all(
		sessions.map(async (session) => {
			const { runId } = session;
			const tag = tags.get(runId)!;
			const identity = identities.get(runId) ?? { key: null, certain: false };
			const id = identity.key ? conversationId(identity.key) : runRowId(runId);

			if (identity.key) await carryOverRunRow(runId, id);
			else {
				unkeyed.add(runId);
				movedDrafts.delete(runId);
			}
			lastIds.set(runId, id);

			return {
				...identity,
				recordedTurn:
					tag.agentId === "codex" && identity.key
						? await codexTurn(identity.key, session.projectPath)
						: identity.recordedTurn,
				runId,
				id,
				previousId: identity.key && unkeyed.has(runId) ? runRowId(runId) : undefined,
				agentId: tag.agentId,
				agentLabel: session.scriptName,
				accountId: tag.accountId ?? DEFAULT_ACCOUNT_ID,
				projectPath: session.projectPath,
				startedAt: Date.parse(session.startedAt),
				title: layout.refs[runId]?.title,
				swarm: swarmOf(layout, runId),
			};
		}),
	);
}

export const runFor = (runs: LiveRun[], id: string) =>
	runs.find((run) => run.id === id) ??
	runs.find((run) => run.previousId === id) ??
	runs.find((run) => run.candidates?.some((key) => conversationId(key) === id));

export async function pickRunTranscript(runId: string, key: ConversationKey) {
	const run = (await liveRuns()).find((candidate) => candidate.runId === runId);
	const offered = run?.candidates?.some((candidate) => conversationId(candidate) === conversationId(key));
	if (!offered) throw new Error("That conversation can't be matched to this session.");

	pickedAt.set(runId, Date.now());
	await savePick(runId, key);
}
