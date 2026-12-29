import type { TaskInput, TaskStatus } from "@/shared/lib/tasks/types";

import { requireTrustedFolder, resolveAccount } from "../../swarm/swarm-accounts";
import { requestAssistantApproval } from "../../swarm/swarm-approval";
import { isCurrentLeader } from "../../swarm/swarm-leaders";
import { Refusal, type SwarmHost, type SwarmTool } from "../../swarm/swarm-tools";
import { trackHandoff } from "../notices/agent-notices";
import type { TaskPort } from "../ports";
import { refuseForbidden } from "../refuse-forbidden";

type Args = Record<string, unknown>;
const string = { type: "string" };
const taskId = { taskId: string };
const project = { project: { ...string, description: "Synced project name or path." } };
const status = { ...string, enum: ["todo", "doing", "done"] };
const fields = {
	name: { ...string, minLength: 1, maxLength: 200 },
	description: string,
	notes: string,
	requirements: { type: "array", maxItems: 20, items: { ...string, maxLength: 300 } },
	priority: { ...string, enum: ["low", "normal", "high"] },
	deadline: { type: ["string", "null"], format: "date" },
	presetId: { type: ["string", "null"] },
};

function lead(host: SwarmHost) {
	if (!host.leader || !isCurrentLeader(host.leader))
		throw new Refusal("Only a live lead launched by Lazify can use the app.");
	return host.leader;
}

function tool(
	name: string,
	description: string,
	properties: Args,
	required: string[],
	run: (args: Args, host: SwarmHost, tasks: TaskPort) => Promise<unknown>,
): SwarmTool {
	return {
		name,
		description,
		inputSchema: { type: "object", properties, required, additionalProperties: false },
		async run(args, host) {
			lead(host);
			const tasks = host.tasks?.();
			if (!tasks) throw new Refusal("Tasks are unavailable. Reopen Lazify and try again.");
			for (const key of Object.keys(args))
				if (!Object.hasOwn(properties, key)) throw new Refusal(`Remove unsupported field "${key}" from ${name}.`);
			return { result: await run(args, host, tasks) };
		},
	};
}

function text(value: unknown, key: string) {
	if (typeof value !== "string" || !value.trim()) throw new Refusal(`Provide non-empty text for ${key}.`);
	return value.trim();
}
function resolve(host: SwarmHost, value: unknown, pathOnly = false) {
	const requested = text(value, "project");
	const projects = host.projects();
	const exact = projects.find((p) => p.projectPath === requested);
	if (exact) return exact;
	const matches = projects.filter((p) => p.projectName.toLowerCase() === requested.toLowerCase());
	if (!pathOnly && matches.length === 1) return matches[0];
	if (!pathOnly && matches.length > 1) throw new Refusal("Several projects share that name. Use a full project path.");
	throw new Refusal(
		`"${requested}" isn't synced. Sync it or choose from: ${projects.map((p) => p.projectName).join(", ") || "no synced projects"}.`,
	);
}
function readStatus(value: unknown): TaskStatus {
	if (value === "todo" || value === "doing" || value === "done") return value;
	throw new Refusal("Choose status todo, doing or done.");
}
function input(args: Args, projectPath: string, base?: TaskInput): TaskInput {
	const { name, description, notes, requirements, priority, deadline, presetId } = {
		description: "",
		notes: "",
		requirements: [],
		priority: "normal",
		deadline: null,
		presetId: null,
		name: "",
		...base,
		...args,
	} as Args;
	const title = text(name, "name");
	if (title.length > 200) throw new Refusal("Limit name to 200 characters.");
	if (typeof description !== "string" || typeof notes !== "string")
		throw new Refusal("Use text for description and notes.");
	if (
		!Array.isArray(requirements) ||
		requirements.length > 20 ||
		requirements.some((r) => typeof r !== "string" || r.length > 300)
	)
		throw new Refusal("Provide at most 20 requirements of up to 300 characters each.");
	if (priority !== "low" && priority !== "normal" && priority !== "high")
		throw new Refusal("Choose priority low, normal or high.");
	if (
		deadline !== null &&
		(typeof deadline !== "string" ||
			!/^\d{4}-\d{2}-\d{2}$/.test(deadline) ||
			!Number.isFinite(Date.parse(deadline)) ||
			new Date(deadline).toISOString().slice(0, 10) !== deadline)
	)
		throw new Refusal("Use a valid YYYY-MM-DD deadline or null.");
	return {
		name: title,
		projectPath,
		description,
		notes,
		requirements,
		priority,
		deadline,
		presetId: presetId === null ? null : text(presetId, "presetId"),
	};
}
async function get(args: Args, host: SwarmHost, tasks: TaskPort) {
	const task = await tasks.get(text(args.taskId, "taskId"));
	lead(host);
	if (!task) throw new Refusal("Task not found. Use task_list to choose a taskId.");
	return task;
}

async function send(args: Args, host: SwarmHost, tasks: TaskPort) {
	const leader = lead(host);
	const task = await get(args, host, tasks);
	const { projectPath, projectName } = resolve(host, task.projectPath, true);
	const sessions = host.sessions?.();
	if (!sessions) throw new Refusal("Sessions unavailable. Reopen Lazify and try again.");
	const existing = args.runId !== undefined;
	if (existing === (args.agentId !== undefined) || (existing && args.account !== undefined))
		throw new Refusal("Choose either runId or agentId. Use account only with agentId.");
	const open = () => {
		const id = text(args.runId, "runId");
		const session = sessions.list().find((s) => s.runId === id);
		if (!session || session.exited) throw new Refusal("Session is gone. Choose an open runId from agents_overview.");
		if (session.swarmRole) throw new Refusal("Use swarm_message for a swarm session.");
		if (session.projectPath !== projectPath) throw new Refusal("Choose a session in the same project as the task.");
		return session;
	};
	const agentId = existing ? open().sourceId : text(args.agentId, "agentId");
	const agent = (await host.agents()).find((a) => a.id === agentId);
	if (!existing && !agent?.available) throw new Refusal("Agent unavailable. Choose an agent from swarm_agents.");
	const agentLabel = agent?.label ?? agentId;
	const account = args.account === undefined ? undefined : text(args.account, "account");
	const login = existing ? undefined : await resolveAccount(host, agentId, account, projectPath);
	await requireTrustedFolder(agentId, login, { projectPath, projectName });
	const accountId = login?.id;
	const built = await tasks.buildPrompt(task.id);
	if (!built?.prompt.trim()) throw new Refusal("Empty task prompt. Check the task and its preset before sending.");
	lead(host);
	refuseForbidden(built.prompt);
	const answer = await requestAssistantApproval(
		leader,
		{
			kind: "app",
			projectPath,
			projectName,
			message: `Send task "${task.name}" to ${agentLabel} in ${projectName}`,
		},
		built.prompt,
	);
	if (answer !== "approved")
		throw new Refusal(`Approval ${answer}. Nothing was sent. Ask the user before retrying.`, projectPath);
	lead(host);
	resolve(host, projectPath, true);
	const runId = existing ? open().runId : await sessions.start({ projectPath, agentId, accountId });
	if (!runId) throw new Refusal("Session failed to start. Check the agent and retry.");
	lead(host);
	const sent = sessions.paste(runId, built.prompt);
	if (existing && (await sent) === false)
		throw new Refusal(
			"The task wasn't sent. The session may have ended or be showing a question only the user can answer: check it with agent_read.",
			projectPath,
		);
	await tasks.recordRun({
		taskId: task.id,
		agentRunId: runId,
		agentLabel,
		presetId: built.presetId,
		generatedPrompt: built.prompt,
	});
	trackHandoff({ leader, runId, label: task.name, projectName });
	let status = task.status;
	if (status === "todo") {
		if (!(await tasks.setStatus(task.id, "doing")))
			throw new Refusal("Prompt sent. Use task_status to retry moving the task to doing.");
		status = "doing";
	}
	return { runId, status };
}

export const taskTools: SwarmTool[] = [
	tool(
		"task_list",
		"List tasks newest first. Supply taskId for full details.",
		{ ...project, status, ...taskId },
		[],
		async (args, host, tasks) => {
			const path = args.project === undefined ? undefined : resolve(host, args.project).projectPath;
			const filter = args.status === undefined ? undefined : readStatus(args.status);
			const rows = args.taskId === undefined ? await tasks.list(path) : [await get(args, host, tasks)];
			return rows
				.filter((t) => (!path || t.projectPath === path) && (!filter || t.status === filter))
				.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
				.map((t) =>
					args.taskId !== undefined
						? t
						: {
								id: t.id,
								project: t.projectPath,
								name: t.name,
								status: t.status,
								priority: t.priority,
								deadline: t.deadline,
								requirementCount: t.requirements.length,
								updatedAt: t.updatedAt,
							},
				);
		},
	),
	tool("task_create", "Create a todo.", { ...project, ...fields }, ["project", "name"], async (args, host, tasks) =>
		tasks.create(input(args, resolve(host, args.project).projectPath)),
	),
	tool(
		"task_update",
		"Edit only the supplied task fields.",
		{ ...taskId, ...fields },
		["taskId"],
		async (args, host, tasks) => {
			const task = await get(args, host, tasks);
			if (!(await tasks.update(task.id, input(args, task.projectPath, task))))
				throw new Refusal("Update failed. Check task_list and retry.");
			return { taskId: task.id, updated: true };
		},
	),
	tool("task_status", "Move a task.", { ...taskId, status }, ["taskId", "status"], async (args, _host, tasks) => {
		const id = text(args.taskId, "taskId");
		const status = readStatus(args.status);
		if (!(await tasks.setStatus(id, status))) throw new Refusal("Task not found. Choose a taskId from task_list.");
		return { taskId: id, status };
	}),
	tool(
		"task_send",
		"Send the preset prompt to an open runId or start agentId in the task project.",
		{ ...taskId, runId: string, agentId: string, account: string },
		["taskId"],
		send,
	),
	tool(
		"task_runs",
		"List task runs. Set includePrompt for exact prompts.",
		{ ...taskId, includePrompt: { type: "boolean" } },
		["taskId"],
		async (args, host, tasks) => {
			const task = await get(args, host, tasks);
			return (await tasks.runs(task.id)).map((r) => ({
				runId: r.agentRunId,
				agent: r.agentLabel,
				status: r.status,
				startedAt: r.startedAt,
				completedAt: r.completedAt,
				...(args.includePrompt === true ? { prompt: r.generatedPrompt } : {}),
			}));
		},
	),
];
