import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";

import type { AppControl } from "../app-control/controller";
import type { SessionPort, TaskPort } from "../assistant/ports";
import { requireTrustedFolder, resolveAccount, type SwarmAccount } from "./swarm-accounts";
import { requestApproval } from "./swarm-approval";
import { leadershipChanged, isCurrentLeader, type Leader } from "./swarm-leaders";
import {
	COMPLETION_MARKER,
	completionRequest,
	newCompletionCode,
	MAX_CONCURRENT_SWARMS,
	MAX_WORKERS,
	launchSwarm,
	normalizedScope,
	planProblem,
	routingProblem,
	WORK_KINDS,
	type SwarmLauncher,
	type SwarmWorker,
} from "./swarm-plan";
import {
	registerWorker,
	type TrackedSwarm,
	LATE_START_MS,
	atSwarmLimit,
	blockedRequest,
	closable,
	reusable,
	listSwarms,
	markReleased,
	markStopped,
	persistTracked,
	readRun,
	reassign,
	runOf,
	swarmReport,
	trackSwarm,
	trackedSwarm,
	waitForChange,
} from "./swarm-runs";

/** What the server needs from the running app. */
export interface SwarmHost {
	leader?: Leader;
	active?: () => boolean;
	projects: () => SyncedWorkspaceProject[];
	agents: () => Promise<AgentDescriptor[]>;
	/** Named logins an agent can run under. Absent when the host has no accounts. */
	accounts?: () => Promise<SwarmAccount[]>;
	/** The screen a launched lead may look at and operate. Absent when no window is ready. */
	appControl?: () => AppControl | undefined;
	/** Open agent sessions in every project, for an assistant lead. */
	sessions?: () => SessionPort | undefined;
	/** Lazify's tasks, for an assistant lead. */
	tasks?: () => TaskPort | undefined;
	launcher: SwarmLauncher;
	write: (runId: string, text: string, valid: () => boolean) => Promise<boolean>;
	stop: (runId: string) => Promise<void>;
	release: (runId: string) => Promise<void>;
	/** Types a notice into a launched leader's terminal. Dropped if that leader is gone. */
	tell?: (leader: Leader | undefined, text: string) => void;
}

/** A problem the caller can fix: shown to the agent as is, and logged as refused. */
export class Refusal extends Error {
	constructor(
		message: string,
		readonly projectPath?: string,
	) {
		super(message);
	}
}

export interface SwarmTool {
	name: string;
	description: string;
	inputSchema: Record<string, unknown>;
	run: (
		args: Record<string, unknown>,
		host: SwarmHost,
	) => Promise<{ result: unknown; projectPath?: string; image?: { data: string; mimeType: string } }>;
}

const MAX_MESSAGE_CHARACTERS = 4_000;
const DEFAULT_WAIT_SECONDS = 30;
const MAX_WAIT_SECONDS = 60;
const TEXT_LIMIT = 2_000;

const text = (args: Record<string, unknown>, key: string) => {
	const value = args[key];
	if (typeof value !== "string" || !value.trim()) throw new Refusal(`"${key}" is required and must be non-empty text.`);
	if (value.length > TEXT_LIMIT && key !== "message") throw new Refusal(`"${key}" is too long (limit ${TEXT_LIMIT}).`);
	return value.trim();
};

function resolveProject(host: SwarmHost, requested: string) {
	const projects = host.projects();
	const byPath = projects.find((project) => project.projectPath === requested);
	if (byPath) return byPath;
	const byName = projects.filter((project) => project.projectName.toLowerCase() === requested.toLowerCase());
	if (byName.length === 1) return byName[0];
	if (byName.length > 1) throw new Refusal(`Several projects are named "${requested}". Use the full projectPath.`);
	throw new Refusal(`"${requested}" isn't a project Lazify has synced. Call swarm_projects for the list.`);
}

type RequestedWorker = SwarmWorker & { account?: string };

const KIND_CHOICES =
	"logic (backend, functionality, deep work) goes to claude; ui (UI, animation) goes to codex; other (neither, such as research or tests) goes to any agent.";

function parseKind(value: unknown, worker: string) {
	const kind = WORK_KINDS.find((candidate) => candidate === value);
	if (kind) return kind;
	const choices = WORK_KINDS.join(", ");
	throw new Refusal(`Worker "${worker}" needs a "kind", one of: ${choices}. ${KIND_CHOICES}`);
}

function parseWorkers(args: Record<string, unknown>): RequestedWorker[] {
	const { workers } = args;
	if (!Array.isArray(workers) || workers.length === 0) throw new Refusal("A swarm needs at least one worker.");
	if (workers.length > MAX_WORKERS) throw new Refusal(`A swarm can have at most ${MAX_WORKERS} workers.`);
	return workers.map((worker) => {
		const entry = (worker ?? {}) as Record<string, unknown>;
		return {
			...(entry.task !== undefined ? { task: text(entry, "task") } : {}),
			name: text(entry, "name"),
			scope: normalizedScope(typeof entry.scope === "string" ? entry.scope : ""),
			kind: parseKind(entry.kind, text(entry, "name")),
			...(entry.agentId !== undefined ? { agentId: text(entry, "agentId") } : {}),
			...(entry.account !== undefined ? { account: text(entry, "account") } : {}),
		};
	});
}

function currentCaller(host: SwarmHost) {
	return host.active?.() !== false && (!host.leader || isCurrentLeader(host.leader));
}

function checkCaller(host: SwarmHost) {
	if (!currentCaller(host)) throw new Refusal("Access expired.");
}

function swarmOf(args: Record<string, unknown>, host: SwarmHost) {
	checkCaller(host);
	const workspaceId = text(args, "workspaceId");
	const swarm = trackedSwarm(workspaceId);
	if (!swarm) throw new Refusal("No swarm started through this server has that workspaceId. Call swarm_start first.");
	if (swarm.leader !== host.leader) throw new Refusal("This swarm belongs to a different caller.");
	return swarm;
}

function workerOf(args: Record<string, unknown>, host: SwarmHost) {
	const swarm = swarmOf(args, host);
	const run = runOf(swarm.workspaceId, text(args, "runId"));
	if (!run) throw new Refusal("That runId isn't a worker of this swarm. Call swarm_status for the workers.");
	return { swarm, run };
}

const declined = (answer: string): never => {
	throw new Refusal(
		answer === "declined"
			? "The user declined. Nothing was started or sent. Ask them in your reply what they'd like instead."
			: "The user didn't answer in time. Nothing was started or sent. Ask them to watch Lazify, then try again.",
	);
};

const workerSchema = {
	type: "object",
	properties: {
		task: { type: "string", description: "Specific assignment for this worker." },
		name: { type: "string", description: "The worker's role, e.g. Implementation." },
		scope: { type: "string", description: "Exclusive file or directory inside the project, e.g. src/api." },
		kind: {
			type: "string",
			enum: [...WORK_KINDS],
			description: KIND_CHOICES,
		},
		agentId: { type: "string", description: "Agent for this worker. Leave out to use the swarm's agentId." },
		account: { type: "string", description: "Login for this worker. Leave out to use the swarm's account." },
	},
	required: ["name", "scope", "kind"],
};
const workspaceProperty = { workspaceId: { type: "string", description: "From swarm_start." } };
const runProperty = { runId: { type: "string", description: "A worker's runId from swarm_start or swarm_status." } };

export const swarmTools: SwarmTool[] = [
	{
		name: "swarm_projects",
		description: "List the projects a swarm may use.",
		inputSchema: { type: "object", properties: {} },
		run: async (_args, host) => ({
			result: host.projects().map(({ projectName, projectPath }) => ({ projectName, projectPath })),
		}),
	},
	{
		name: "swarm_agents",
		description: "List the agents that can run a swarm worker.",
		inputSchema: { type: "object", properties: {} },
		run: async (_args, host) => ({
			result: (await host.agents()).filter((agent) => agent.available).map(({ id, label }) => ({ id, label })),
		}),
	},
	{
		name: "swarm_accounts",
		description:
			"List the logins an agent can run under: id, label, whether it is the one currently chosen, and per agent whether it is signed_in, signed_out or unknown.",
		inputSchema: { type: "object", properties: {} },
		run: async (_args, host) => ({
			result: ((await host.accounts?.()) ?? []).map(({ id, label, active, signIn }) => ({
				id,
				label,
				active: !!active,
				signIn: signIn ?? {},
			})),
		}),
	},
	{
		name: "swarm_start",
		description: `Start a swarm in Lazify's Live Monitor. The user must approve first; this waits for their answer. At most ${MAX_WORKERS} workers and ${MAX_CONCURRENT_SWARMS} live swarms. Scopes must not overlap.`,
		inputSchema: {
			type: "object",
			properties: {
				project: { type: "string", description: "projectPath or projectName from swarm_projects." },
				operation: { type: "string", description: "Short name for the swarm." },
				objective: { type: "string", description: "The shared objective every worker receives." },
				agentId: { type: "string", description: "An id from swarm_agents, for workers that don't set their own." },
				account: {
					type: "string",
					description:
						"Optional: the id or name of the login, from swarm_accounts, for workers that don't set their own. Leave out to use the account currently chosen in Lazify.",
				},
				workers: { type: "array", items: workerSchema, minItems: 1, maxItems: MAX_WORKERS },
				reportCompletion: {
					type: "boolean",
					description:
						"Ask each worker to print an explicit completion line, so swarm_status can tell 'task done' from 'idle'. Adds a short paragraph to each worker's instruction. Default false.",
				},
			},
			required: ["project", "operation", "objective", "agentId", "workers"],
		},
		run: async (args, host) => {
			const project = resolveProject(host, text(args, "project"));
			const [operation, objective, agentId] = [text(args, "operation"), text(args, "objective"), text(args, "agentId")];
			const requested = parseWorkers(args);
			const account = args.account === undefined ? undefined : text(args, "account");
			const reportCompletion = args.reportCompletion;
			if (reportCompletion !== undefined && typeof reportCompletion !== "boolean")
				throw new Refusal('"reportCompletion" must be true or false.', project.projectPath);
			const reportsCompletion = reportCompletion === true;
			const agents = await host.agents();
			const accounts = (await host.accounts?.()) ?? [];
			const snapshot: SwarmHost = { ...host, accounts: async () => accounts };
			const labelOf = (id: string) => agents.find((agent) => agent.id === id)?.label ?? id;
			const problem =
				planProblem({ operation, objective, agentId, workers: requested }, agents) ??
				requested
					.map((worker) => routingProblem(worker, worker.agentId ?? agentId, agents, accounts))
					.find((found) => found !== null);
			if (problem) throw new Refusal(problem, project.projectPath);
			const resolved = await Promise.all(
				requested.map(async ({ account: own, ...worker }) => {
					const workerAgent = worker.agentId ?? agentId;
					const login = await resolveAccount(snapshot, workerAgent, own ?? account, project.projectPath);
					await requireTrustedFolder(workerAgent, login, project);
					return {
						worker: { ...worker, ...(login ? { accountId: login.id } : {}) },
						agentLabel: labelOf(workerAgent),
						accountLabel: login?.label,
					};
				}),
			);
			const workers = resolved.map((entry) => entry.worker);
			const joined = (labels: (string | undefined)[]) => [...new Set(labels.filter(Boolean))].join(", ");
			const accountLabel = joined(resolved.map((entry) => entry.accountLabel));
			const limitMessage = `${MAX_CONCURRENT_SWARMS} swarms are already running. Wait for one to finish or stop it with swarm_stop.`;
			if (atSwarmLimit()) throw new Refusal(limitMessage, project.projectPath);

			checkCaller(host);
			const askedAt = Date.now();
			const answer = await requestApproval({
				kind: "start",
				projectPath: project.projectPath,
				projectName: project.projectName,
				operation,
				objective,
				agentLabel: joined(resolved.map((entry) => entry.agentLabel)),
				...(accountLabel ? { accountLabel } : {}),
				reportsCompletion,
				workers: resolved.map((entry) => ({
					...entry.worker,
					agentLabel: entry.agentLabel,
					...(entry.accountLabel ? { accountLabel: entry.accountLabel } : {}),
				})),
			});
			if (answer !== "approved") declined(answer);
			checkCaller(host);
			if (atSwarmLimit()) throw new Refusal(limitMessage, project.projectPath);

			let batch: TrackedSwarm | undefined;
			const launcher: SwarmLauncher = {
				start: async (input) => {
					if (!currentCaller(host)) return null;
					try {
						return await host.launcher.start(input);
					} catch {
						return null;
					}
				},
				createWorkspace(input) {
					const workspace = host.launcher.createWorkspace(input);
					if (trackedSwarm(workspace.id)) throw new Refusal("Workspace ID already in use.");
					batch = trackSwarm(
						{
							leader: host.leader,
							workspaceId: workspace.id,
							projectPath: project.projectPath,
							operation,
							starting: true,
							earlyExits: new Map(),
						},
						[],
					);
					return workspace;
				},
				register(workspaceId, worker) {
					if (batch?.workspaceId !== workspaceId || !currentCaller(host)) return null;
					const run = registerWorker(batch, worker);
					if (!run) return null;
					const id = run.runId;
					return () =>
						currentCaller(host) &&
						runOf(workspaceId, id) === run &&
						!run.stopping &&
						(run.state === "running" || run.state === "waiting");
				},
			};
			const launched = await launchSwarm(launcher, {
				leaderManaged: !!host.leader,
				project,
				operation,
				objective,
				agentId,
				workers,
				reportCompletion: reportsCompletion,
			}).finally(() => {
				if (batch) {
					delete batch.earlyExits;
					batch.starting = false;
					persistTracked();
				}
			});
			checkCaller(host);
			if (!batch || trackedSwarm(launched.workspace.id) !== batch) throw new Refusal("Launch expired.");
			const failed = launched.workers.filter((worker) => worker.runId === null).map((worker) => worker.name);
			if (failed.length === launched.workers.length)
				throw new Refusal(
					"No worker could be started. Check the agent is installed and signed in.",
					project.projectPath,
				);
			const startedWorkers = launched.workers.map(({ runId, name, scope }) => ({ runId, name, scope }));
			if (Date.now() - askedAt > LATE_START_MS) {
				const listed = startedWorkers.map((worker) => `${worker.name} (runId=${worker.runId})`).join(", ");
				host.tell?.(
					host.leader,
					`[Lazify swarm] Your swarm_start "${operation}" was approved and started after your call may have timed out. workspaceId=${launched.workspace.id}. Workers: ${listed}. Use swarm_status or swarm_list with this workspaceId.`,
				);
			}
			return {
				projectPath: project.projectPath,
				result: {
					status: "approved",
					workspaceId: launched.workspace.id,
					workers: startedWorkers,
					...(failed.length ? { notStarted: failed } : {}),
				},
			};
		},
	},
	{
		name: "swarm_list",
		description:
			"List the swarms you started: workspaceId, operation and each worker's runId, name and state. Use it to find a workspaceId again, for example after swarm_start timed out while the user was approving.",
		inputSchema: { type: "object", properties: {} },
		run: async (_args, host) => {
			checkCaller(host);
			return { result: { swarms: listSwarms(host.leader) } };
		},
	},
	{
		name: "swarm_status",
		description:
			"Per worker: `state` is about the session (running, waiting for input, finished = exited cleanly, failed, stopped) and `completion` is about the task (reported = the worker printed its explicit completion line, pending = asked but not yet, not_requested). Idle is never read as done. `blocked.need` is what a worker says it needs before it can go on. `settled` is true when every worker has reported completion or ended, none is blocked and no stop is pending. To wait for a change, call swarm_wait instead of polling this.",
		inputSchema: { type: "object", properties: workspaceProperty, required: ["workspaceId"] },
		run: async (args, host) => {
			const swarm = swarmOf(args, host);
			return { projectPath: swarm.projectPath, result: swarmReport(swarm.workspaceId) };
		},
	},
	{
		name: "swarm_wait",
		description: `Wait until the swarm settles, a worker is blocked, or, with \`untilWorkerDone\` true, a worker reports done or ends, or \`timeoutSeconds\` passes (default ${DEFAULT_WAIT_SECONDS}, at most ${MAX_WAIT_SECONDS}). Returns what swarm_status returns, plus \`reason\`: settled, blocked, worker_done or timeout. Use it instead of polling swarm_status.`,
		inputSchema: {
			type: "object",
			properties: {
				...workspaceProperty,
				timeoutSeconds: { type: "number", minimum: 1, maximum: MAX_WAIT_SECONDS, default: DEFAULT_WAIT_SECONDS },
				untilWorkerDone: { type: "boolean", description: "Also return as soon as any worker reports done or ends." },
			},
			required: ["workspaceId"],
		},
		run: async (args, host) => {
			const swarm = swarmOf(args, host);
			const { timeoutSeconds = DEFAULT_WAIT_SECONDS } = args;
			if (typeof timeoutSeconds !== "number" || !Number.isFinite(timeoutSeconds))
				throw new Refusal('"timeoutSeconds" must be a number of seconds.', swarm.projectPath);
			const seconds = Math.min(MAX_WAIT_SECONDS, Math.max(1, timeoutSeconds));
			const reason = await waitForChange(swarm.workspaceId, seconds * 1000, args.untilWorkerDone === true);
			checkCaller(host);
			if (trackedSwarm(swarm.workspaceId) !== swarm)
				throw new Refusal("Swarm changed while waiting.", swarm.projectPath);
			return { projectPath: swarm.projectPath, result: { ...swarmReport(swarm.workspaceId), reason } };
		},
	},
	{
		name: "swarm_read",
		description:
			"Read a worker's output as plain text. Without `since` you get the latest page. Pass the returned `cursor` as `since` to continue; `more` says whether there is more.",
		inputSchema: {
			type: "object",
			properties: { ...workspaceProperty, ...runProperty, since: { type: "integer", minimum: 0 } },
			required: ["workspaceId", "runId"],
		},
		run: async (args, host) => {
			const { swarm, run } = workerOf(args, host);
			const { since } = args;
			if (since !== undefined && (!Number.isInteger(since) || (since as number) < 0))
				throw new Refusal('"since" must be the cursor from an earlier swarm_read.');
			return { projectPath: swarm.projectPath, result: readRun(run, since as number | undefined) };
		},
	},
	{
		name: "swarm_message",
		description:
			"Send a follow-up instruction to one live worker, for example to answer a handoff request, or to reuse a worker that reported completion (it becomes live again). The user must approve each message.",
		inputSchema: {
			type: "object",
			properties: { ...workspaceProperty, ...runProperty, message: { type: "string" } },
			required: ["workspaceId", "runId", "message"],
		},
		run: async (args, host) => {
			const { swarm, run } = workerOf(args, host);
			const message = text(args, "message");
			if (message.length > MAX_MESSAGE_CHARACTERS)
				throw new Refusal(`Keep the message under ${MAX_MESSAGE_CHARACTERS} characters.`, swarm.projectPath);
			if (message.includes(COMPLETION_MARKER))
				throw new Refusal(
					`Leave "${COMPLETION_MARKER}" out of the message: a worker's completion is only what it prints itself.`,
					swarm.projectPath,
				);
			if (run.stopping || (run.state !== "running" && run.state !== "waiting"))
				throw new Refusal(`That worker is ${run.state}, so it can't receive a message.`, swarm.projectPath);
			const answer = await requestApproval({
				kind: "message",
				projectPath: swarm.projectPath,
				projectName: swarm.projectPath.split("/").pop() ?? swarm.projectPath,
				workerName: run.name,
				message,
			});
			if (answer !== "approved") declined(answer);
			checkCaller(host);
			if (run.runId !== text(args, "runId") || !["waiting", "running"].includes(run.state))
				throw new Refusal("Worker changed during approval.");
			const id = run.runId;
			const valid = () =>
				currentCaller(host) &&
				trackedSwarm(swarm.workspaceId) === swarm &&
				runOf(swarm.workspaceId, id) === run &&
				!run.stopping &&
				(run.state === "running" || run.state === "waiting");
			if (!valid()) throw new Refusal("Worker changed during approval.");
			// A prior marker can be redrawn by the terminal. Only the new code
			// can settle this assignment. Keep opt-out workers uninstrumented.
			const code = run.completionCode ? newCompletionCode() : undefined;
			const restore = reassign(run, code);
			if (swarm.summary) {
				delete swarm.summary;
				leadershipChanged();
			}
			const payload = message + (code ? completionRequest(code) + blockedRequest(code) : "");
			let delivered = false;
			try {
				delivered = await host.write(id, payload + "\n", valid);
			} finally {
				if (!delivered) restore();
			}
			if (!delivered || !valid())
				throw new Refusal(
					"Worker delivery cancelled or access expired. The worker may be showing a question only the user can answer: check it with swarm_read.",
				);
			return { projectPath: swarm.projectPath, result: { status: "approved", delivered: true } };
		},
	},
	{
		name: "swarm_summary",
		description:
			"Publish your consolidated result in your swarm after checking worker outputs. Include failures and incomplete work. Only for a verified local leader.",
		inputSchema: {
			type: "object",
			properties: { ...workspaceProperty, summary: { type: "string", maxLength: TEXT_LIMIT } },
			required: ["workspaceId", "summary"],
		},
		run: async (args, host) => {
			const swarm = swarmOf(args, host);
			if (!host.leader || !swarm.runIds.length || !swarmReport(swarm.workspaceId)?.settled)
				throw new Refusal("Only the verified leader of a settled swarm can publish a result.");
			swarm.summary = text(args, "summary");
			leadershipChanged();
			return { projectPath: swarm.projectPath, result: { published: true } };
		},
	},
	{
		name: "swarm_release",
		description:
			"Close finished workers: removes their panel from Live Monitor and ends the session if it is still open. Works for a worker that reported completion, or whose session finished, failed or was stopped. A worker that reported stays idle and `reusable` until you choose: reuse it with swarm_message, or release it here (give runId, or omit it to release every such worker). Refuses a worker that is still running without having reported; use swarm_stop for that. Nothing is deleted and git is untouched.",
		inputSchema: { type: "object", properties: { ...workspaceProperty, ...runProperty }, required: ["workspaceId"] },
		run: async (args, host) => {
			const swarm = swarmOf(args, host);
			const single = args.runId !== undefined;
			const runs = single ? [workerOf(args, host).run.runId] : [...swarm.runIds];
			const released: string[] = [];
			const failed: string[] = [];
			for (const runId of runs) {
				checkCaller(host);
				const run = runOf(swarm.workspaceId, runId);
				if (!run || !closable(run)) {
					if (single)
						throw new Refusal(
							`That worker is still running and hasn't reported completion (it is ${run?.state}), so it can't be released. Wait for it, or use swarm_stop.`,
							swarm.projectPath,
						);
					continue;
				}
				if (run.stopping) throw new Refusal("Worker stop already pending.");
				const sessionEnded = !reusable(run);
				run.stopping = true;
				try {
					try {
						await host.release(runId);
					} catch (error) {
						if (!sessionEnded && runs.length === 1) throw error;
						if (!sessionEnded) {
							failed.push(runId);
							continue;
						}
					}
					if (runOf(swarm.workspaceId, runId) !== run) throw new Refusal("Worker changed during release.");
					markReleased(run);
					released.push(runId);
				} finally {
					if (run.runId === runId) delete run.stopping;
				}
				checkCaller(host);
			}
			if (failed.length)
				throw new Refusal(
					`Couldn't close ${failed.join(", ")}. Closed: ${released.join(", ") || "none"}. Try those again.`,
					swarm.projectPath,
				);
			return { projectPath: swarm.projectPath, result: { released } };
		},
	},
	{
		name: "swarm_stop",
		description:
			"Stop one worker (give runId) or every worker in the swarm. Stops the sessions only: nothing is deleted and git is untouched.",
		inputSchema: { type: "object", properties: { ...workspaceProperty, ...runProperty }, required: ["workspaceId"] },
		run: async (args, host) => {
			const swarm = swarmOf(args, host);
			const runs = args.runId === undefined ? [...swarm.runIds] : [workerOf(args, host).run.runId];
			const stopped: string[] = [];
			const failed: string[] = [];
			for (const runId of runs) {
				checkCaller(host);
				const run = runOf(swarm.workspaceId, runId);
				if (run?.state !== "running" && run?.state !== "waiting") continue;
				if (run.stopping) throw new Refusal("Worker stop already pending.");
				run.stopping = true;
				try {
					try {
						await host.stop(runId);
					} catch (error) {
						if (runs.length === 1) throw error;
						failed.push(runId);
						continue;
					}
					if (runOf(swarm.workspaceId, runId) !== run) throw new Refusal("Worker changed during stop.");
					markStopped(run);
					stopped.push(runId);
				} finally {
					if (run.runId === runId) delete run.stopping;
				}
				checkCaller(host);
			}
			if (failed.length)
				throw new Refusal(
					`Couldn't stop ${failed.join(", ")}, still running. Stopped: ${stopped.join(", ") || "none"}. Try those again.`,
					swarm.projectPath,
				);
			return { projectPath: swarm.projectPath, result: { stopped } };
		},
	},
];
