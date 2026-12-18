import { hidesValue, REDACTED, redactTokens } from "../../app-control/snapshot/redact";
import { requestAssistantApproval } from "../../swarm/swarm-approval";
import { isCurrentLeader, type Leader } from "../../swarm/swarm-leaders";
import { SwarmScreen } from "../../swarm/swarm-screen";
import { Refusal, type SwarmHost, type SwarmTool } from "../../swarm/swarm-tools";
import { trackHandoff, trackRead } from "../notices/agent-notices";
import type { SessionPort } from "../ports";

const string = { type: "string" };
const page = 4000;

export function text(value: unknown, key: string) {
	if (typeof value !== "string" || !value.trim()) throw new Refusal(`Provide non-empty text for "${key}".`);
	return value;
}

export function check(leader?: Leader): asserts leader is Leader {
	if (!leader || !isCurrentLeader(leader)) throw new Refusal("Only a live lead launched by Lazify can use the app.");
}

export function access(host: SwarmHost) {
	const { leader } = host;
	check(leader);
	const port = host.sessions?.();
	if (!port) throw new Refusal("Sessions unavailable. Open Lazify and try again.");
	return { leader, port };
}

export function session(port: SessionPort, id: unknown, send = false) {
	const runId = text(id, "runId");
	const found = port.list().find((s) => s.runId === runId);
	if (!found) throw new Refusal("Unknown runId. Choose an open session from agents_overview.");
	if (send && found.exited) throw new Refusal("Session exited. Start another with agent_start.");
	if (send && found.swarmRole) throw new Refusal("Swarm session. Use swarm_message instead.");
	return found;
}

async function output(port: SessionPort, runId: string) {
	const raw = await port.backlog(runId);
	const screen = new SwarmScreen();
	try {
		screen.write(raw);
		const field = document.createElement("input");
		return screen
			.text()
			.split("\n")
			.map((line) => {
				field.name = line;
				return hidesValue(field) ? REDACTED : redactTokens(line);
			})
			.join("\n");
	} finally {
		screen.dispose();
	}
}

export async function approve(leader: Leader, projectPath: string, projectName: string, message: string, carried = "") {
	check(leader);
	const answer = await requestAssistantApproval(leader, { kind: "app", projectPath, projectName, message }, carried);
	if (answer !== "approved")
		throw new Refusal(`Approval ${answer}. Nothing was sent or started. Ask the user before retrying.`, projectPath);
	check(leader);
}

function project(host: SwarmHost, name: string) {
	const projects = host.projects();
	const exact = projects.find((p) => p.projectPath === name);
	if (exact) return exact;
	const matches = projects.filter((p) => p.projectName.toLowerCase() === name.toLowerCase());
	if (matches.length === 1) return matches[0];
	if (matches.length) throw new Refusal("Several projects share that name. Use the full path.");
	throw new Refusal(
		`Project isn't synced. Choose from ${projects.map((p) => p.projectName).join(", ") || "no projects (sync one first)"}.`,
	);
}

export const sessionTools: SwarmTool[] = [
	{
		name: "agents_overview",
		description:
			"List projects, task counts and open sessions with recent output. State is best effort: ended if exited, idle at a prompt, otherwise working.",
		inputSchema: { type: "object", properties: {} },
		async run(_, host) {
			const { leader, port } = access(host);
			const tasks = host.tasks?.();
			const all = port.list();
			const result = await Promise.all(
				host.projects().map(async ({ projectPath, projectName }) => {
					const sessions = await Promise.all(
						all
							.filter((s) => s.projectPath === projectPath)
							.map(async (s) => {
								const tail = (await output(port, s.runId)).slice(-300);
								const state = s.exited ? "ended" : /(?:^|\n)\s*[>›❯$#]\s*$/.test(tail) ? "idle" : "working";
								return {
									runId: s.runId,
									agent: s.sourceId,
									title: redactTokens(s.title),
									swarmRole: s.swarmRole,
									state,
									tail,
								};
							}),
					);
					const summary = { projectPath, projectName, sessions };
					if (!tasks) return summary;
					const counts = { todo: 0, doing: 0, done: 0 };
					for (const task of await tasks.list(projectPath)) counts[task.status]++;
					return { ...summary, taskCounts: counts };
				}),
			);
			check(leader);
			return { result };
		},
	},
	{
		name: "agent_read",
		description:
			"Read the latest 4000 cleaned characters. Pass since 0 for the beginning or the returned cursor to continue.",
		inputSchema: {
			type: "object",
			properties: { runId: string, since: { type: "integer", minimum: 0 } },
			required: ["runId"],
		},
		async run({ runId: id, since }, host) {
			const { leader, port } = access(host);
			const { runId, projectPath } = session(port, id);
			if (since !== undefined && (typeof since !== "number" || !Number.isSafeInteger(since) || since < 0))
				throw new Refusal("Use a non-negative integer for since.");
			const record = leader.assistant ? trackRead(leader, runId) : undefined;
			const data = await output(port, runId);
			check(leader);
			const from = Math.min(since ?? Math.max(0, data.length - page), data.length);
			const cursor = Math.min(from + page, data.length);
			if (cursor === data.length && cursor > from) {
				const tail = data.slice(-page);
				record?.(async () => {
					const latest = await output(port, runId);
					return latest.length === cursor && latest.endsWith(tail);
				});
			}
			return { projectPath, result: { runId, text: data.slice(from, cursor), cursor, more: cursor < data.length } };
		},
	},
	{
		name: "agent_send",
		description: "Send a message to an open non-swarm agent session with project approval.",
		inputSchema: { type: "object", properties: { runId: string, text: string }, required: ["runId", "text"] },
		async run(args, host) {
			const { leader, port } = access(host);
			const { runId, projectPath, projectName, title } = session(port, args.runId, true);
			const message = text(args.text, "text");
			await approve(
				leader,
				projectPath,
				projectName,
				`Send to ${title} in ${projectName}: "${message.slice(0, 200)}"`,
				message,
			);
			if (session(port, runId, true).projectPath !== projectPath)
				throw new Refusal("Project changed. Refresh agents_overview.");
			if (!(await port.write(runId, message, () => isCurrentLeader(leader))))
				throw new Refusal("Message failed. Check agents_overview for a live session.");
			trackHandoff({ leader, runId, projectName, label: title });
			return { projectPath, result: { runId, sent: true } };
		},
	},
	{
		name: "agent_start",
		description:
			"Start an available agent in a project by name or path, optionally with an account name or id and first prompt.",
		inputSchema: {
			type: "object",
			properties: { project: string, agentId: string, account: string, title: string, prompt: string },
			required: ["project", "agentId"],
		},
		async run(args, host) {
			const { leader, port } = access(host);
			const { projectPath, projectName } = project(host, text(args.project, "project").trim());
			const agentId = text(args.agentId, "agentId").trim();
			const title = args.title === undefined ? undefined : text(args.title, "title");
			const prompt = args.prompt === undefined ? undefined : text(args.prompt, "prompt");
			const agent = (await host.agents()).find((a) => a.id === agentId && a.available);
			if (!agent) throw new Refusal("Agent unavailable. Choose one from swarm_agents.");
			let accountId;
			if (args.account !== undefined) {
				const wanted = text(args.account, "account").trim().toLowerCase();
				const accounts = (await host.accounts?.()) ?? [];
				accountId = accounts.find((a) => a.id.toLowerCase() === wanted || a.label.toLowerCase() === wanted)?.id;
				if (!accountId)
					throw new Refusal(
						`Unknown account. Omit account or choose from: ${accounts.map((a) => a.label).join(", ") || "none"}.`,
					);
			}
			await approve(leader, projectPath, projectName, `Start ${agent.label} in ${projectName}`, prompt);
			const runId = await port.start({ projectPath, agentId, accountId, title });
			if (!runId) throw new Refusal("Agent failed to start. Check availability with swarm_agents.");
			if (prompt) {
				check(leader);
				port.paste(runId, prompt);
				trackHandoff({ leader, runId, projectName, label: title ?? agent.label });
			}
			return { projectPath, result: { runId } };
		},
	},
];
