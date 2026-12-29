import { leaderFor } from "@/features/agents/lib/swarm/swarm-leaders";
import { announceReplacement, beginRestart, disposeRun, endRestart, isRestarting, rebindRun } from "@/shared/terminal";

import { loadWallLayout } from "./monitor-session-registry";

/**
 * Runs an agent's session again in the terminal it is already in.
 *
 * Nothing is closed. The tab, the monitor panel, the terminal and its
 * scrollback all stay where they are — only the process behind them is
 * replaced, which is the one part that cannot be re-themed while it runs. The
 * kill is announced first, so everything that reacts to a session ending knows
 * to sit still.
 *
 * The conversation comes with it, when this run's own transcript is known. A
 * session nobody has spoken to yet has written none and starts empty, and one
 * that can't be told apart starts empty rather than in another conversation.
 *
 * Answers with the run that took over, or null when none did — the caller owns
 * whatever it is showing and has to know which happened.
 */
export interface RestartableSession {
	runId: string;
	kind: "agent" | "script";
	/** The agent's id, which is what decides the resume flag. */
	sourceId: string;
	projectPath: string;
}

export async function restartAgentSession(session: RestartableSession): Promise<string | null> {
	if (session.kind !== "agent" || !session.runId || isRestarting(session.runId)) return null;

	// The generic newest-conversation heuristic cannot identify a swarm member.
	const ref = loadWallLayout().refs[session.runId];
	if (leaderFor(session.runId) || ref?.swarmRole === "leader") return null;

	// Claimed before anything is awaited. Finding the transcript to resume takes
	// a moment, and the session is already promised to a restart by then.
	beginRestart(session.runId);

	const accountId = (await globalThis.lazify.agentRunAccount(session.runId).catch(() => null)) ?? undefined;

	const ownSessionId =
		ref?.swarmRole === "worker" || ref?.workspaceId
			? undefined
			: (await globalThis.lazify.listSessions().catch(() => [])).find((open) => open.runId === session.runId)
					?.sessionId;
	const transcripts = ownSessionId
		? await globalThis.lazify.listAgentSessions(session.projectPath, 100, accountId).catch(() => [])
		: [];
	const resumable = transcripts.find(
		(transcript) => transcript.agentId === session.sourceId && transcript.sessionId === ownSessionId,
	);

	try {
		await globalThis.lazify.stopScript(session.runId);
	} catch {
		const open = await globalThis.lazify.listSessions().catch(() => null);
		if (!open || open.some(({ runId }) => runId === session.runId)) {
			endRestart(session.runId);
			return null;
		}
	}

	try {
		const { runId } = await globalThis.lazify.openAgentTerminal(
			session.sourceId,
			session.projectPath,
			undefined,
			undefined,
			resumable?.sessionId,
			undefined,
			accountId,
		);

		rebindRun(session.runId, runId);
		announceReplacement(session.runId, runId);

		return runId;
	} catch {
		// The old session is gone and no new one arrived, so what is on screen is
		// showing something that no longer exists.
		endRestart(session.runId);
		disposeRun(session.runId);
		announceReplacement(session.runId, null);

		return null;
	}
}
