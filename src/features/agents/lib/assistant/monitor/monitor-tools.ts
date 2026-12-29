import { redactTokens } from "../../app-control/snapshot/redact";
import type { SwarmTool } from "../../swarm/swarm-tools";
import { cleanTranscript } from "../log/assistant-log";
import { access, check } from "../sessions/session-tools";

type Reason = "waiting-for-input" | "exited" | "idle-too-long" | "looks-stuck" | "error-in-output";

const IDLE_MS = 10 * 60_000;
const STUCK_MS = 5 * 60_000;
const TAIL_CHARS = 200;
const ERROR = /\b(error|exception|traceback|fatal|failed|panic)\b|ECONN|ENOENT|EACCES/i;
const QUESTION = /\[y\/n\]|\(y\/n\)|\bdo you want\b|\bpress enter\b|\bapprove\b|\bproceed\?|\?\s*$/i;
const PROMPT = /(?:^|\n)\s*[>›❯$#]\s*$/;

const lastChange = new Map<string, { tail: string; since: number }>();

function unchangedMs(runId: string, tail: string, now: number) {
	const seen = lastChange.get(runId);
	if (seen?.tail === tail) return now - seen.since;
	lastChange.set(runId, { tail, since: now });
	return 0;
}

function reasonFor(exited: boolean, tail: string, quietMs: number): Reason | undefined {
	if (exited) return "exited";
	const last = tail.slice(-TAIL_CHARS);
	if (ERROR.test(last)) return "error-in-output";
	if (QUESTION.test(last)) return "waiting-for-input";
	if (PROMPT.test(tail)) return quietMs >= IDLE_MS ? "idle-too-long" : undefined;
	return quietMs >= STUCK_MS ? "looks-stuck" : undefined;
}

export const monitorTools: SwarmTool[] = [
	{
		name: "agents_attention",
		description:
			"List only open agent sessions that need attention (waiting-for-input, exited, idle-too-long, looks-stuck, error-in-output) with a short tail, plus counts of healthy sessions. The port exposes no activity time, so idle and stuck are judged from how long the output has stayed unchanged across calls to this tool; the first call can't report them.",
		inputSchema: { type: "object", properties: {} },
		async run(_, host) {
			const { leader, port } = access(host);
			const now = Date.now();
			const sessions = port.list();
			const checked = await Promise.all(
				sessions.map(async (s) => {
					const tail = cleanTranscript(await port.backlog(s.runId).catch(() => "")).slice(-300);
					return { s, tail, reason: reasonFor(s.exited, tail, unchangedMs(s.runId, tail, now)) };
				}),
			);
			check(leader);
			const open = new Set(sessions.map((s) => s.runId));
			for (const runId of lastChange.keys()) if (!open.has(runId)) lastChange.delete(runId);
			const attention = checked.flatMap(({ s, tail, reason }) =>
				reason
					? [
							{
								runId: s.runId,
								project: s.projectName,
								title: redactTokens(s.title),
								reason,
								tail: redactTokens(tail.slice(-TAIL_CHARS)),
							},
						]
					: [],
			);
			return { result: { attention, healthy: checked.length - attention.length, total: checked.length } };
		},
	},
];
