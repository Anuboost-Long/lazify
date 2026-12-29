import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

import type { MonitorWorkspace } from "../../hooks/monitor-session-registry";
import type { SwarmAccount } from "./swarm-accounts";

export const MAX_WORKERS = 6;
export const MAX_CONCURRENT_SWARMS = 2;

export const WORK_KINDS = ["logic", "ui", "other"] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

const KIND_AGENT: Partial<Record<WorkKind, string>> = { logic: "claude", ui: "codex" };

export interface SwarmWorker {
	task?: string;
	name: string;
	scope: string;
	kind?: WorkKind;
	/** Overrides the plan's agent for this worker. */
	agentId?: string;
	/** Overrides the plan's account for this worker. */
	accountId?: string;
}

export interface SwarmPlan {
	leaderManaged?: boolean;
	/** Ask each worker for the explicit completion line. Off by default, so the instruction matches a swarm started by hand. */
	reportCompletion?: boolean;
	project: SyncedWorkspaceProject;
	operation: string;
	objective: string;
	agentId: string;
	accountId?: string;
	workers: SwarmWorker[];
}

export function normalizedScope(scope: string) {
	const trimmed = scope.trim();
	const path = trimmed
		.split("/")
		.filter((part) => part && part !== ".")
		.join("/");
	if (trimmed.startsWith("/")) return `/${path}`;
	return path || (trimmed && ".");
}

// macOS treats names that differ only in case or accent encoding as one file.
const sameFileKey = (scope: string) => scope.normalize("NFC").toLowerCase();
const contains = (outer: string, inner: string) => outer === "." || outer === inner || inner.startsWith(`${outer}/`);

export function scopesOverlap(scopes: string[]) {
	const keys = scopes.map(sameFileKey);
	return keys.some((outer, index) => keys.some((inner, other) => index !== other && contains(outer, inner)));
}

export function scopeProblem(scopes: string[]) {
	if (scopes.some((scope) => !scope)) return "Every worker needs an exclusive file or directory scope.";
	if (scopesOverlap(scopes)) return "Worker scopes overlap. Give each worker a distinct file or directory.";
	return null;
}

const escapesProject = (scope: string) => /^(?:\/|~(?:\/|$))/.test(scope) || scope.split("/").includes("..");

/** Why a swarm can't start, in words the person or agent can act on, or null when it can. */
export function planProblem(
	plan: { operation: string; objective: string; agentId: string; workers: SwarmWorker[] },
	agents: AgentDescriptor[],
): string | null {
	if (!plan.operation.trim()) return "Give the swarm an operation name.";
	if (!plan.objective.trim()) return "Give the swarm a shared objective.";
	const missing = (
		plan.workers.length ? plan.workers.map((worker) => worker.agentId ?? plan.agentId) : [plan.agentId]
	).find((agentId) => !agents.some((agent) => agent.id === agentId && agent.available));
	if (missing !== undefined)
		return `Agent "${missing}" isn't available. Call swarm_agents to see which agents can start.`;
	if (plan.workers.length === 0) return "A swarm needs at least one worker.";
	if (plan.workers.length > MAX_WORKERS) return `A swarm can have at most ${MAX_WORKERS} workers.`;
	if (plan.workers.some((worker) => !worker.name.trim())) return "Every worker needs a name.";
	const scopes = plan.workers.map((worker) => normalizedScope(worker.scope));
	if (scopes.some(escapesProject)) return "Worker scopes must be paths inside the project.";
	return scopeProblem(scopes);
}

/** Why this kind of work belongs to a different agent, or null when the worker's agent may take it. */
export function routingProblem(
	worker: SwarmWorker,
	agentId: string,
	agents: AgentDescriptor[],
	accounts: SwarmAccount[],
): string | null {
	const wanted = worker.kind && KIND_AGENT[worker.kind];
	if (!wanted || wanted === agentId) return null;
	if (!agents.some((agent) => agent.id === wanted && agent.available)) return null;
	if (accounts.length > 0 && accounts.every((account) => account.signIn?.[wanted] === "signed_out")) return null;
	return `Worker "${worker.name}" does ${worker.kind} work, which goes to the "${wanted}" agent, not "${agentId}". Set that worker's agentId to "${wanted}".`;
}

export const COMPLETION_MARKER = "LAZIFY-SWARM-DONE";

/**
 * The worker's completion line, matched only as a whole line of its own: at
 * line start (after spaces and the agent's own bullet), the marker, this
 * worker's code, then an optional summary, ended by a newline. A quote (`>`),
 * list dash, code span or mid-sentence mention is not a signal, and neither is
 * a line still being written.
 */
export const completionLine = (code: string) =>
	new RegExp(`^[ \\t\u23FA\u25CF\u2022]*${COMPLETION_MARKER}[ \\t]+${code}(?:[ \\t]+([^\\n]*))?\\n`, "m");

export const completionRequest = (code: string) =>
	`\n\nCompletion signal: when your scope is finished and you have checked your work, print one line made of the word ${COMPLETION_MARKER}, then a single space, then the code ${code}, then a single space and one sentence summarising what you did. Print it once, only when you are done, and never for anyone else's work.`;

export function workerInstruction(operation: string, objective: string, worker: SwarmWorker, completionCode?: string) {
	return `You are the ${worker.name} worker in the "${operation}" swarm. Shared objective: ${objective}${worker.task ? `\n\nYour assignment: ${worker.task}` : ""}\n\nYour exclusive scope is: ${worker.scope}\n\nShared-folder contract: modify only your scope; preserve unrelated changes; never reset, checkout, stash, delete, or overwrite another worker's work. If you need a file outside your scope or encounter a conflict, stop and report the handoff instead of changing it.${completionCode ? completionRequest(completionCode) : ""}`;
}

/** Reads the names back out of `workerInstruction`, also when a list has cut the text short. */
export function workerOfPrompt(prompt: string) {
	const [, name, operation] = /^You are the (.+?) worker in the "([^"…]+)/.exec(prompt) ?? [];
	return name && operation ? { name, operation } : null;
}

export type WorkerReady = (runId: string) => (() => boolean) | null;

export interface SwarmLauncher {
	/** Register before the monitor waits for its async listing. */
	register?: (workspaceId: string, worker: LaunchedWorker) => (() => boolean) | null;
	createWorkspace: (input: Omit<MonitorWorkspace, "id" | "createdAt">) => MonitorWorkspace;
	start: (input: {
		projectPath: string;
		kind: "agent";
		sourceId: string;
		accountId?: string;
		workspaceId: string;
		title: string;
		instruction: string;
		onWorkerReady?: WorkerReady;
	}) => Promise<string | null>;
}

export interface LaunchedWorker extends SwarmWorker {
	runId: string | null;
	completionCode?: string;
}

export const newCompletionCode = () => crypto.randomUUID().replaceAll("-", "").slice(0, 16);

/** What the Launch swarm button and the swarm server both run, so a swarm is the same either way. */
export async function launchSwarm(launcher: SwarmLauncher, plan: SwarmPlan) {
	const workspace = launcher.createWorkspace({
		name: plan.operation,
		...(plan.leaderManaged ? { leaderManaged: true } : {}),
		projectPath: plan.project.projectPath,
		projectName: plan.project.projectName,
	});
	const workers: LaunchedWorker[] = await Promise.all(
		plan.workers.map(async (worker) => {
			const completionCode = plan.reportCompletion ? newCompletionCode() : undefined;
			const assignment = { ...worker, completionCode };
			const accountId = worker.accountId ?? plan.accountId;
			let registered: string | undefined;
			const register = launcher.register;
			const onWorkerReady = (runId: string) => {
				if (!register || registered !== undefined) return null;
				const valid = register(workspace.id, { ...assignment, runId });
				if (valid) registered = runId;
				return valid;
			};
			const runId = await launcher.start({
				projectPath: plan.project.projectPath,
				kind: "agent",
				sourceId: worker.agentId ?? plan.agentId,
				...(accountId ? { accountId } : {}),
				workspaceId: workspace.id,
				title: worker.name,
				instruction: workerInstruction(plan.operation, plan.objective, worker, completionCode),
				...(register ? { onWorkerReady } : {}),
			});
			// Hosts without a monitor hook return their run ID directly.
			if (register && runId && registered === undefined) onWorkerReady(runId);
			return { ...assignment, runId: register ? (registered ?? null) : runId };
		}),
	);
	return { workspace, workers };
}
