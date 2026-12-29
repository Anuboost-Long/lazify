import { desktop } from "@chain/sdk";

import { accountSignIn, readAccountIdentity } from "@/shared/lib/agents/account-identity";
import { accountEnvFor, agentHomes, DEFAULT_ACCOUNT_ID, listAgentAccounts } from "@/shared/lib/agents/accounts-store";
import { watchAgentActivity } from "@/shared/lib/agents/agent-activity-watcher";
import type { AgentActivityEvent } from "@/shared/lib/agents/agent-activity-watcher";
import { getAgentDefinition, listAgents as listRegisteredAgents, resumeArgs } from "@/shared/lib/agents/agent-registry";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import { accountOfTranscript, listAccountSessions } from "@/shared/lib/agents/agent-sessions";
import { AttentionDetector } from "@/shared/lib/agents/attention-detector";
import { Autopilot } from "@/shared/lib/agents/autopilot";
import type { AutopilotHold } from "@/shared/lib/agents/autopilot-policy";
import { launchExtrasFor } from "@/shared/lib/agents/launch-extras";
import { prepareSessionLint } from "@/shared/lib/agents/session-lint";
import { logError } from "@/shared/lib/diagnostics/logger";

import { autopilotSettings, isAutopilotActive } from "./autopilot";
import { formatAfterTurn } from "./formatting";
import { setAgentBusy } from "./keep-awake";
import {
	killPty,
	listPtySessions,
	onPtyData,
	onScriptStatus,
	ptyBacklog,
	ptySessionTags,
	ptyWrite,
	startPty,
} from "./terminal";

export type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
export { setAgentBudget } from "@/shared/lib/agents/agent-limits-store";
export { listAgentSessions } from "@/shared/lib/agents/agent-sessions";
export { getAgentUsage } from "@/shared/lib/agents/agent-usage";
export {
	addAgentAccount,
	listAgentAccounts,
	removeAgentAccount,
	renameAgentAccount,
	setActiveAgentAccount,
} from "@/shared/lib/agents/accounts-store";
export type { AgentAccount } from "@/shared/lib/agents/accounts-store";
export { addCustomAgent, removeCustomAgent } from "@/shared/lib/agents/custom-agents-store";
export type { CustomAgent, CustomAgentInput } from "@/shared/lib/agents/custom-agents-store";

const ACCOUNT_AGENTS = ["claude", "codex"];

export async function listAccountDetails() {
	const perAgent = await Promise.all(
		ACCOUNT_AGENTS.map(async (agentId) =>
			Promise.all(
				(await agentHomes(agentId)).map(async (home) => ({
					agentId,
					...home,
					...(await readAccountIdentity(agentId, home.accountId)),
				})),
			),
		),
	);
	return perAgent.flat();
}

/** Every account, Default included, and whether each agent is signed in under it. */
export async function listAccountSignIns() {
	const { accounts, activeId } = await listAgentAccounts();
	return Promise.all(
		[{ id: DEFAULT_ACCOUNT_ID, label: "Default" }, ...accounts].map(async (account) => ({
			...account,
			active: account.id === activeId,
			signIn: Object.fromEntries(
				await Promise.all(
					ACCOUNT_AGENTS.map(async (agentId) => [agentId, await accountSignIn(agentId, account.id)] as const),
				),
			),
		})),
	);
}

export interface AgentRunEvent {
	runId: string;
	projectPath: string;
	projectName: string;
	agentLabel: string;
}

export interface AgentAttentionEvent extends AgentRunEvent {
	waiting: boolean;
	hold: AutopilotHold | null;
}

export interface AutopilotAnsweredEvent extends AgentRunEvent {
	question: string;
	optionLabel: string;
}

const AGENT_TAG = "agent";

const runs = new Map<string, AgentRunEvent & { hidden: boolean }>();
const leftoverAssistants = new Set<string>();
const attentionListeners = new Set<(event: AgentAttentionEvent) => void>();
const doneListeners = new Set<(event: AgentRunEvent) => void>();
const focusListeners = new Set<(event: { runId: string; projectPath: string }) => void>();
const autopilotListeners = new Set<(event: AutopilotAnsweredEvent) => void>();
const activityListeners = new Set<(event: AgentActivityEvent) => void>();
const busyListeners = new Set<(event: { runId: string; busy: boolean }) => void>();

const DONE_NOTIFICATION = "agent-done:";

async function alertWhenAway(id: string, title: string, body: string) {
	if (await desktop.attention.isFocused()) return;

	await desktop.attention.notify({ id, title, body });
	await desktop.attention.requestAttention();
}

const assistantRuns = new Set<string>();
const reportedDone = new Set<string>();

const describe = (runId: string): AgentRunEvent | null => {
	const run = runs.get(runId);
	if (!run || assistantRuns.has(runId)) return null;

	return { runId, projectPath: run.projectPath, projectName: run.projectName, agentLabel: run.agentLabel };
};

const emitAttention = (runId: string, waiting: boolean, hold: AutopilotHold | null = null) => {
	const run = describe(runId);
	if (!run) return;

	for (const listener of attentionListeners) listener({ ...run, waiting, hold });

	if (waiting) {
		void alertWhenAway(
			`agent-waiting:${runId}`,
			`${run.agentLabel} needs you`,
			`${run.projectName} is waiting for a response.`,
		);
	}
};

const detector = new AttentionDetector(
	(runId) => {
		const run = describe(runId);
		if (!run) return;

		reportedDone.add(runId);
		for (const listener of doneListeners) listener(run);

		void formatAfterTurn(run.projectPath).catch(() => undefined);

		void alertWhenAway(
			`${DONE_NOTIFICATION}${runId}`,
			`${run.agentLabel} is done`,
			`${run.projectName} finished the task you gave it.`,
		);
	},
	(runId, busy) => {
		setAgentBusy(runId, busy);
		for (const listener of busyListeners) listener({ runId, busy });
	},
);

const autopilot = new Autopilot({
	isActive: (runId) => {
		const run = runs.get(runId);
		return run !== undefined && detector.isTracked(runId) && isAutopilotActive(run.projectPath);
	},
	getScreen: (runId) => detector.screen(runId),
	isWaiting: (runId) => detector.isWaiting(runId),
	answer: (runId, keys) => {
		detector.clear(runId);
		ptyWrite(runId, keys);
	},
	onAnswered: (runId, { question, optionLabel }) => {
		const run = describe(runId);
		if (!run) return;

		for (const listener of autopilotListeners) listener({ ...run, question, optionLabel });
	},
	onHeld: (runId, detail) => emitAttention(runId, true, detail.hold),
});

const remember = (runId: string, projectPath: string, agentLabel: string, hidden: boolean) =>
	runs.set(runId, {
		runId,
		projectPath,
		projectName: projectPath.slice(projectPath.lastIndexOf("/") + 1),
		agentLabel,
		hidden,
	});

let watching: Promise<void> | null = null;

function watchAgents(): Promise<void> {
	watching ??= (async () => {
		await autopilotSettings();

		desktop.attention.onNotificationClick((id) => {
			if (!id.startsWith(DONE_NOTIFICATION)) return;

			const runId = id.slice(DONE_NOTIFICATION.length);
			const run = runs.get(runId);
			if (!run) return;

			for (const listener of focusListeners) listener({ runId, projectPath: run.projectPath });
		});

		onPtyData(({ runId, data }) => {
			const waiting = detector.push(runId, data);
			if (waiting === null) return;

			if (waiting && autopilot.willConsider(runId)) {
				autopilot.consider(runId);
				return;
			}

			emitAttention(runId, waiting);
		});

		onScriptStatus(({ runId, status, exitCode }) => {
			if (status === "running") return;
			const run = describe(runId);
			// A null exit code means the user closed the run themselves, which needs no alert.
			if (run && exitCode !== null && (exitCode !== 0 || !reportedDone.has(runId))) {
				void alertWhenAway(
					`agent-exited:${runId}`,
					exitCode === 0 ? `${run.agentLabel} has stopped` : `${run.agentLabel} failed`,
					exitCode === 0
						? `${run.projectName} ended before finishing a task.`
						: `${run.projectName} exited with code ${exitCode}.`,
				);
			}
			reportedDone.delete(runId);
			detector.forget(runId);
			autopilot.forget(runId);
			runs.delete(runId);
		});

		try {
			const tags = await ptySessionTags();
			const sessions = await listPtySessions();

			await Promise.all(
				sessions.map(async (session) => {
					const tag = tags.get(session.runId);
					if (tag?.kind !== AGENT_TAG) return;

					// An assistant's access lived in the page that started it, so one found here can never work again.
					if (tag.assistant === "true") {
						leftoverAssistants.add(session.runId);
						await killPty(session.runId).catch(() => undefined);
						return;
					}

					remember(session.runId, session.projectPath, session.scriptName, tag.hidden === "true");
					const { data } = await ptyBacklog(session.runId);
					if (detector.restore(session.runId, data)) emitAttention(session.runId, true);
				}),
			);
		} catch {
			// Restoring earlier sessions must not block opening new ones.
		}
	})().catch((error) => {
		watching = null;
		throw error;
	});

	return watching;
}

export async function listAgents(): Promise<AgentDescriptor[]> {
	return listRegisteredAgents();
}

export async function openAgentTerminal(
	agentId: string,
	projectPath: string,
	cols = 120,
	rows = 30,
	resumeSessionId?: string,
	hidden = false,
	accountId?: string,
	swarmLead?: import("@/shared/lib/agents/launch-extras").LeadExtras,
): Promise<{ runId: string }> {
	if (swarmLead && (swarmLead.agentId !== agentId || hidden))
		throw new Error("Swarm access requires a lead of the chosen agent.");
	const [, definition] = await Promise.all([watchAgents(), getAgentDefinition(agentId)]);
	if (!definition) {
		throw new Error(`Unknown agent: ${agentId}`);
	}

	const resume = resumeSessionId ? resumeArgs(agentId, resumeSessionId) : null;
	const pinnedSessionId = agentId === "claude" ? (resumeSessionId ?? crypto.randomUUID()) : undefined;
	const knownSessionId = pinnedSessionId ?? (resume ? resumeSessionId : undefined);

	// Findings from the app's own analysis, wired into this session only.
	const [lint, account] = await Promise.all([
		prepareSessionLint(agentId, projectPath),
		accountId ??
			(resumeSessionId ? accountOfTranscript(agentId, projectPath, resumeSessionId) : Promise.resolve(null)).then(
				async (found) => found ?? (await listAgentAccounts()).activeId,
			),
	]);

	const extras = launchExtrasFor(agentId);

	const runId = await startPty({
		command: definition.binary,
		beforeStart: swarmLead,
		args: [
			...definition.args,
			...extras.args,
			...(resume ?? []),
			...(pinnedSessionId && !resume ? ["--session-id", pinnedSessionId] : []),
			...lint.args,
		],
		cwd: projectPath,
		scriptName: definition.label,
		cols,
		rows,
		env: { ...lint.env, ...extras.env, ...(await accountEnvFor(agentId, account)) },
		tags: {
			kind: AGENT_TAG,
			agentId,
			hidden: String(hidden),
			accountId: account,
			...(swarmLead?.assistant ? { assistant: "true" } : {}),
			...(knownSessionId ? { sessionId: knownSessionId } : {}),
		},
	});

	remember(runId, projectPath, definition.label, hidden);
	if (swarmLead?.assistant) assistantRuns.add(runId);
	detector.track(runId);

	return { runId };
}

const codexSessionIds = new Map<string, string>();
const codexLookupAt = new Map<string, number>();
const CODEX_LOOKUP_RETRY_MS = 10_000;
const CODEX_START_SLACK_MS = 5_000;

/** Codex session ids are UUIDv7: the first 48 bits are the creation time in ms. */
const uuidV7Time = (id: string) =>
	/^[0-9a-f]{8}-[0-9a-f]{4}-7/i.test(id) ? Number.parseInt(id.replaceAll("-", "").slice(0, 12), 16) : null;

/** Codex can't be told its session id at launch, so give each open session the conversation created after it started. */
export async function codexSessionIdsFor(
	sessions: readonly { runId: string; projectPath: string; startedAt: string; sessionId?: string }[],
): Promise<Map<string, string>> {
	const tags = await ptySessionTags();
	const unresolved = sessions.filter(
		(session) =>
			!session.sessionId &&
			tags.get(session.runId)?.kind === AGENT_TAG &&
			tags.get(session.runId)?.agentId === "codex" &&
			!codexSessionIds.has(session.runId) &&
			Date.now() - (codexLookupAt.get(session.runId) ?? 0) > CODEX_LOOKUP_RETRY_MS,
	);
	for (const projectPath of new Set(unresolved.map((session) => session.projectPath))) {
		for (const session of unresolved)
			if (session.projectPath === projectPath) codexLookupAt.set(session.runId, Date.now());
		const open = sessions
			.filter((session) => session.projectPath === projectPath && tags.get(session.runId)?.agentId === "codex")
			.map((session) => ({ runId: session.runId, startedAt: Date.parse(session.startedAt) }));
		const claimed = new Set(
			sessions.filter((other) => other.projectPath === projectPath && other.sessionId).map((other) => other.sessionId),
		);
		const owned = new Map<string, string[]>();
		for (const transcript of await listAccountSessions(projectPath).catch(() => [])) {
			if (transcript.agentId !== "codex" || claimed.has(transcript.sessionId)) continue;
			const createdAt = uuidV7Time(transcript.sessionId);
			const owner = open
				.filter((session) => session.startedAt <= (createdAt ?? Number.NaN) + CODEX_START_SLACK_MS)
				.sort((left, right) => right.startedAt - left.startedAt)[0];
			if (owner) owned.set(owner.runId, [...(owned.get(owner.runId) ?? []), transcript.sessionId]);
		}
		for (const [runId, ids] of owned)
			codexSessionIds.set(runId, ids.sort((left, right) => (uuidV7Time(left) ?? 0) - (uuidV7Time(right) ?? 0))[0]);
	}
	return codexSessionIds;
}

export async function agentRunAccount(runId: string): Promise<string | null> {
	return (await ptySessionTags()).get(runId)?.accountId ?? null;
}

export async function isAgentRun(runId: string): Promise<boolean> {
	await watchAgents();
	return detector.isTracked(runId);
}

export async function isHiddenRun(runId: string): Promise<boolean> {
	await watchAgents();
	return runs.get(runId)?.hidden ?? leftoverAssistants.has(runId);
}

export async function isWaiting(runId: string): Promise<boolean> {
	await watchAgents();
	return detector.isWaiting(runId);
}

export function agentTurn(runId: string): "waiting" | "working" | "idle" {
	if (detector.isWaiting(runId)) return "waiting";
	return detector.isBusy(runId) ? "working" : "idle";
}

export function clearAttentionOnSubmit(runId: string, data: string): void {
	if (/[\r\n]/.test(data) && detector.clear(runId)) {
		emitAttention(runId, false);
	}
}

function subscribe<T>(listeners: Set<(value: T) => void>, callback: (value: T) => void) {
	void watchAgents();
	listeners.add(callback);

	return () => {
		listeners.delete(callback);
	};
}

export const onAgentAttention = (callback: (event: AgentAttentionEvent) => void) =>
	subscribe(attentionListeners, callback);

export const onAgentDone = (callback: (event: AgentRunEvent) => void) => subscribe(doneListeners, callback);

export const onAgentBusy = (callback: (event: { runId: string; busy: boolean }) => void) =>
	subscribe(busyListeners, callback);

export const onAgentFocus = (callback: (event: { runId: string; projectPath: string }) => void) =>
	subscribe(focusListeners, callback);

export const onAutopilotAnswered = (callback: (event: AutopilotAnsweredEvent) => void) =>
	subscribe(autopilotListeners, callback);

let watchingActivity: Promise<() => void> | null = null;

export const onAgentActivity = (callback: (event: AgentActivityEvent) => void) => {
	watchingActivity ??= watchAgentActivity((event) => {
		for (const listener of activityListeners) listener(event);
	}).catch((error: unknown) => {
		watchingActivity = null;
		void logError("agents", "Agent activity can't be watched", error);
		return () => undefined;
	});
	activityListeners.add(callback);

	return () => {
		activityListeners.delete(callback);
	};
};
