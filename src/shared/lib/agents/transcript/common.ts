import type { ChatItem, FileChange, PlanStep, ToolKind } from "@/shared/lib/agents/chat/contract";

export type Json = Record<string, unknown>;

export interface Line {
	offset: number;
	record: Json;
}

export interface Parsed {
	items: ChatItem[];
	ended: boolean;
}

const TEXT_CAP = 64 * 1024;

export const isObject = (value: unknown): value is Json =>
	typeof value === "object" && value !== null && !Array.isArray(value);

export const object = (value: unknown): Json => (isObject(value) ? value : {});
export const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
export const string = (value: unknown): string => (typeof value === "string" ? value : "");

export function time(value: unknown): number | undefined {
	const at = Date.parse(string(value));
	return Number.isNaN(at) ? undefined : at;
}

export function cap(text: string): { text: string; truncated?: true } {
	return text.length > TEXT_CAP ? { text: text.slice(0, TEXT_CAP), truncated: true } : { text };
}

export function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	return array(content)
		.map((block) => string(object(block).text))
		.filter(Boolean)
		.join("\n");
}

export function toolKind(name: string): ToolKind {
	if (name.startsWith("mcp__")) return "mcp";
	if (/^(Bash|BashOutput|shell|shell_command|local_shell|exec|exec_command)$/.test(name)) return "command";
	if (/^(Read|view_image|read_file)$/.test(name)) return "read";
	if (/^(Grep|Glob|ToolSearch|LS)$/.test(name)) return "search";
	if (/^(WebSearch|WebFetch|web_search|web_fetch)$/.test(name)) return "web";
	if (/^(Agent|Task|spawn_agent)$/.test(name)) return "subagent";
	return "other";
}

const TARGET_KEYS = ["command", "cmd", "file_path", "notebook_path", "path", "pattern", "query", "url", "description"];

export function targetOf(input: Json): string {
	const value =
		TARGET_KEYS.map((key) => input[key]).find(Boolean) ??
		Object.values(input).find((entry) => typeof entry === "string");
	const text = Array.isArray(value) ? value.join(" ") : string(value);
	return text.trim().split("\n")[0].slice(0, 300);
}

const linesOf = (text: string) => (text ? text.replace(/\n$/, "").split("\n") : []);

export function replacementHunk(before: string, after: string): string[] {
	const removed = linesOf(before);
	const added = linesOf(after);
	return [
		`@@ -${removed.length ? 1 : 0},${removed.length} +${added.length ? 1 : 0},${added.length} @@`,
		...removed.map((line) => `-${line}`),
		...added.map((line) => `+${line}`),
	];
}

export function fileChange(path: string, kind: FileChange["kind"], body: string): FileChange {
	const lines = body.split("\n");
	const { text, truncated } = cap(body);
	return {
		path,
		kind,
		added: lines.filter((line) => line.startsWith("+") && !line.startsWith("+++ ")).length,
		removed: lines.filter((line) => line.startsWith("-") && !line.startsWith("--- ")).length,
		diff: text ? `--- a/${path.replace(/^\//, "")}\n+++ b/${path.replace(/^\//, "")}\n${text}` : undefined,
		truncated,
	};
}

export function planSteps(entries: unknown): PlanStep[] {
	return array(entries).map((entry) => {
		const step = object(entry);
		const status = string(step.status);
		return {
			text: string(step.content) || string(step.step) || string(step.text),
			status:
				status === "completed" || step.completed === true ? "done" : status === "in_progress" ? "active" : "pending",
		};
	});
}

export function settle(items: ChatItem[], lastTurnId: string, ended: boolean): ChatItem[] {
	const interrupted = new Set(
		items.filter((item) => item.kind === "marker" && item.marker === "interrupted").map((item) => item.turnId),
	);

	return items.map((item) => {
		if ((item.kind !== "tool" && item.kind !== "file-change") || item.status !== "running") return item;
		if (interrupted.has(item.turnId)) return { ...item, status: "stopped" as const };
		return ended || item.turnId !== lastTurnId ? { ...item, status: "unknown" as const } : item;
	});
}
