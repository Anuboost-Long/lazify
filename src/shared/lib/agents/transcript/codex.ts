import type { ChatItem, FileChange, ToolCall, ToolStatus } from "@/shared/lib/agents/chat/contract";

import {
	array,
	cap,
	fileChange,
	type Json,
	type Line,
	object,
	type Parsed,
	planSteps,
	replacementHunk,
	settle,
	string,
	targetOf,
	textOf,
	time,
	toolKind,
} from "./common";

const INJECTED =
	/^(# AGENTS\.md instructions|<\/?(environment_context|permissions|user_instructions|skills_instructions|turn_aborted|guardian_\w+|codex_internal_context|image|subagent_notification|recommended_plugins)\b)/;
const CALLS = new Set(["function_call", "custom_tool_call", "local_shell_call"]);
const OUTPUTS = new Set(["function_call_output", "custom_tool_call_output"]);
const QUIET_RESPONSES = new Set([
	"additional_tools",
	"agent_message",
	"compaction",
	"configuration_update",
	"ghost_snapshot",
	"image_generation_call",
	"tool_search_call",
	"tool_search_output",
]);

type Source = "item" | "event" | "response";
const RANK: Record<Source, number> = { item: 2, event: 1, response: 0 };

interface Entry {
	item: ChatItem;
	source?: Source;
	role?: string;
}

interface Call {
	entry: Entry;
	callId: string;
	output?: string;
	covered: boolean;
}

export const isCodexTurnStart = (record: Json) =>
	record.type === "event_msg" && ["task_started", "user_message"].includes(string(object(record.payload).type));

function argumentsOf(payload: Json): Json {
	try {
		return object(JSON.parse(string(payload.arguments)));
	} catch {
		return {};
	}
}

const shellText = (command: unknown) => {
	const parts = array(command).map(string);
	return parts.length === 3 && parts[1] === "-lc" ? parts[2] : parts.join(" ") || string(command);
};

const unescaped = (quoted = "") => quoted.replace(/\\n/g, "\n").replace(/\\(["'`\\])/g, "$1");

function changesOf(changes: unknown): FileChange[] {
	return Object.entries(object(changes)).map(([path, value]) => {
		const change = object(value);
		const content = string(change.content);
		if (change.type === "add") return fileChange(path, "added", replacementHunk("", content).join("\n"));
		if (change.type === "delete") return fileChange(path, "deleted", replacementHunk(content, "").join("\n"));
		const moved = string(change.move_path);
		return fileChange(moved || path, moved ? "renamed" : "modified", string(change.unified_diff).replace(/\n$/, ""));
	});
}

function patchChanges(patch: string): FileChange[] {
	return patch.split(/^(?=\*\*\* (?:Add|Update|Delete) File: )/m).flatMap((section) => {
		const header = /^\*\*\* (Add|Update|Delete) File: (.+)/.exec(section);
		if (!header) return [];
		const body = section
			.split("\n")
			.slice(1)
			.filter((line) => !line.startsWith("***"))
			.join("\n")
			.replace(/\n$/, "");
		const kind = header[1] === "Add" ? "added" : header[1] === "Delete" ? "deleted" : "modified";
		return [fileChange(header[2], kind, body)];
	});
}

const statusOf = (status: unknown, failed = false): ToolStatus => {
	if (status === "declined") return "declined";
	if (status === "in_progress") return "running";
	return failed || status === "failed" ? "failed" : "done";
};

type Base = Pick<ChatItem, "id" | "turnId" | "at">;

const toolEntry = (base: Base, tool: ToolCall, status: ToolStatus, output = ""): Entry => {
	const capped = cap(output);
	return {
		item: { ...base, kind: "tool", tool, status, output: capped.text || undefined, truncated: capped.truncated },
	};
};

function completedItem(item: Json, base: Base): Entry | null {
	const type = string(item.type);
	const message = (role: "user" | "assistant"): Entry | null => {
		const images = array(item.content).filter((block) => string(object(block).type).includes("image")).length;
		const text = textOf(item.content);
		if (!text && !images) return null;
		return {
			source: "item",
			role,
			item: {
				...base,
				kind: "message",
				role,
				...cap(text),
				attachments: images ? Array.from({ length: images }, (_, index) => `Image ${index + 1}`) : undefined,
				delivery: role === "user" ? "accepted" : undefined,
			},
		};
	};

	switch (type) {
		case "UserMessage":
			return message("user");
		case "AgentMessage":
			return message("assistant");
		case "Reasoning": {
			const text = array(item.summary_text).map(string).join("\n\n");
			return { source: "item", role: "reasoning", item: { ...base, kind: "reasoning", ...(text ? cap(text) : {}) } };
		}
		case "CommandExecution": {
			const command = shellText(item.command);
			const parsed = string(object(array(item.parsed_cmd)[0]).type);
			const duration = object(item.duration);
			return toolEntry(
				base,
				{
					kind: parsed === "read" ? "read" : parsed === "search" || parsed === "list_files" ? "search" : "command",
					name: "exec_command",
					target: targetOf({ command }),
					input: cap(command).text,
					exitCode: typeof item.exit_code === "number" ? item.exit_code : undefined,
					durationMs:
						typeof duration.secs === "number"
							? duration.secs * 1000 + Math.round(Number(duration.nanos ?? 0) / 1e6)
							: undefined,
				},
				statusOf(item.status),
				string(item.aggregated_output),
			);
		}
		case "FileChange":
			return { item: { ...base, kind: "file-change", files: changesOf(item.changes), status: statusOf(item.status) } };
		case "McpToolCall": {
			const result = object(item.result);
			const name = `mcp__${string(item.server)}__${string(item.tool)}`;
			const input = object(item.arguments);
			return toolEntry(
				base,
				{ kind: "mcp", name, target: targetOf(input), input: cap(JSON.stringify(input, null, 2)).text },
				statusOf(item.status, result.isError === true),
				textOf(result.content),
			);
		}
		case "Extension": {
			const kind = string(item.kind);
			const web = kind.includes("web");
			return toolEntry(
				base,
				{
					kind: web ? "web" : "other",
					name: kind,
					target: targetOf({ query: item.query, url: object(item.action).url, path: item.savedPath }),
				},
				statusOf(item.status, Boolean(item.failure)),
			);
		}
		case "ImageView":
			return toolEntry(base, { kind: "read", name: "view_image", target: string(item.path) }, "done");
		case "SubAgentActivity":
			return toolEntry(
				{ ...base, id: string(item.agent_thread_id) || base.id },
				{ kind: "subagent", name: "spawn_agent", target: string(item.agent_path) },
				"done",
			);
		case "ContextCompaction":
			return { item: { ...base, kind: "marker", marker: "compacted" } };
		case "Plan":
			return { item: { ...base, kind: "message", role: "assistant", ...cap(string(item.text)) } };
		case "TodoList":
			return { item: { ...base, kind: "plan", steps: planSteps(item.items) } };
		default:
			return { item: { ...base, kind: "unsupported", label: type } };
	}
}

const eventMessage = (base: Base, role: "user" | "assistant", text: string): Entry => ({
	source: "event",
	role,
	item: { ...base, kind: "message", role, ...cap(text), delivery: role === "user" ? "accepted" : undefined },
});

function callEntry(payload: Json, base: Base): Entry | null {
	const action = object(payload.action);
	const name = string(payload.name) || "shell";
	const input = payload.type === "local_shell_call" ? action : argumentsOf(payload);
	const id = string(payload.call_id) || base.id;

	if (name === "update_plan") return { item: { ...base, id, kind: "plan", steps: planSteps(input.plan) } };
	if (["wait", "write_stdin", "send_message"].includes(name)) return null;
	if (name === "apply_patch") {
		const files = patchChanges(string(payload.input) || string(input.input));
		return { item: { ...base, id, kind: "file-change", files, status: "running" } };
	}

	const code = string(payload.input);
	if (name === "exec" && code.includes("write_stdin") && !code.includes("exec_command")) return null;
	const quoted = /\bcmd\s*:\s*(["'`])((?:\\.|(?!\1)[\s\S])*)\1/.exec(code)?.[2];
	const command = shellText(input.command) || string(input.cmd) || unescaped(quoted);

	return toolEntry(
		{ ...base, id },
		{
			kind: toolKind(name),
			name,
			target: targetOf(command ? { command } : code ? { command: code } : input),
			input: cap(code || JSON.stringify(input, null, 2)).text,
		},
		"running",
	);
}

function finishCall({ entry, output }: Call): Entry {
	const { item } = entry;
	if ((item.kind !== "tool" && item.kind !== "file-change") || output === undefined) return entry;
	if (output.startsWith("Script running")) return entry;

	const exit = /(?:exit(?:ed)? (?:with )?code:? |"exit_code":)(\d+)/i.exec(output.slice(0, 500))?.[1];
	const status: ToolStatus = output.startsWith("Script failed") || Number(exit) > 0 ? "failed" : "done";
	if (item.kind === "file-change") return { ...entry, item: { ...item, status } };
	const capped = cap(output);

	return {
		...entry,
		item: {
			...item,
			status,
			output: capped.text,
			truncated: capped.truncated,
			tool: { ...item.tool, exitCode: exit ? Number(exit) : undefined },
		},
	};
}

export function codexItems(lines: Line[]): Parsed {
	const entries: Entry[] = [];
	const calls: Call[] = [];
	const itemTurns = new Set<string>();
	let turnId = "";
	let ended: boolean | undefined;

	const coverPending = (finished?: ChatItem) => {
		const command = finished?.kind === "tool" ? finished.tool.target : undefined;
		for (const call of calls) {
			const { item } = call.entry;
			const stillRunning =
				call.output?.startsWith("Script running") && item.kind === "tool" && item.tool.target === command;
			if (item.kind !== "plan" && (call.output === undefined || stillRunning)) call.covered = true;
		}
	};

	for (const { offset, record } of lines) {
		const payload = object(record.payload);
		const type = string(payload.type);
		const meta = object(payload.internal_chat_message_metadata_passthrough);
		turnId = string(meta.turn_id) || string(payload.turn_id) || turnId;
		const base: Base = { id: `@${offset}`, turnId, at: time(record.timestamp) };

		if (record.type === "event_msg") {
			if (type === "task_started") ended = false;
			else if (type === "task_complete") ended = true;
			else if (type === "turn_aborted") {
				ended = true;
				entries.push({ item: { ...base, kind: "marker", marker: "interrupted" } });
			} else if (type === "user_message" && !INJECTED.test(string(payload.message))) {
				ended = false;
				entries.push(eventMessage(base, "user", string(payload.message)));
			} else if (type === "agent_message") entries.push(eventMessage(base, "assistant", string(payload.message)));
			else if (type === "agent_reasoning")
				entries.push({
					source: "event",
					role: "reasoning",
					item: { ...base, kind: "reasoning", ...cap(string(payload.text)) },
				});
			else if (type === "plan_update")
				entries.push({ item: { ...base, kind: "plan", steps: planSteps(payload.plan) } });
			else if (type === "error")
				entries.push({ item: { ...base, kind: "marker", marker: "error", ...cap(string(payload.message)) } });
			else if (type === "patch_apply_end") {
				const call = calls.find((candidate) => candidate.callId === payload.call_id);
				if (call) call.covered = true;
				else coverPending();
				entries.push({
					item: {
						...base,
						kind: "file-change",
						files: changesOf(payload.changes),
						status: payload.success === false ? "failed" : "done",
					},
				});
			} else if (type === "item_completed") {
				const item = object(payload.item);
				const entry = completedItem(item, { ...base, id: string(item.id) || base.id });
				if (!entry) continue;
				itemTurns.add(turnId);
				if (entry.item.kind !== "message" && entry.item.kind !== "reasoning") coverPending(entry.item);
				const seen = entries.findIndex((candidate) => candidate.item.id === entry.item.id);
				if (seen < 0) entries.push(entry);
				else entries[seen] = entry;
			}
		} else if (record.type === "response_item") {
			if (type === "message") {
				const role = string(payload.role);
				const text = array(payload.content)
					.map((block) => string(object(block).text))
					.filter((part) => part && !(role === "user" && INJECTED.test(part.trimStart())))
					.join("\n");
				if ((role === "user" || role === "assistant") && text) {
					if (role === "user") ended = ended === undefined ? undefined : false;
					entries.push({ ...eventMessage(base, role, text), source: "response" });
				}
			} else if (type === "reasoning") {
				const text = textOf(payload.summary);
				entries.push({
					source: "response",
					role: "reasoning",
					item: { ...base, kind: "reasoning", ...(text ? cap(text) : {}) },
				});
			} else if (CALLS.has(type)) {
				const entry = callEntry(payload, base);
				if (!entry) continue;
				entries.push(entry);
				calls.push({ entry, callId: string(payload.call_id), covered: false });
			} else if (OUTPUTS.has(type)) {
				const call = calls.find((candidate) => candidate.callId === payload.call_id);
				if (call) call.output = textOf(payload.output);
			} else if (type === "web_search_call") {
				const action = object(payload.action);
				entries.push({
					...toolEntry(base, { kind: "web", name: "web_search", target: targetOf(action) }, "done"),
					source: "response",
					role: "web",
				});
			} else if (!QUIET_RESPONSES.has(type) && (payload.content || payload.call_id)) {
				entries.push({ item: { ...base, kind: "unsupported", label: type } });
			}
		}
	}

	return {
		items: settle(chosen(entries, calls, itemTurns), turnId, ended ?? false),
		ended: ended ?? entries.length === 0,
	};
}

function chosen(entries: Entry[], calls: Call[], itemTurns: Set<string>): ChatItem[] {
	const byEntry = new Map(calls.map((call) => [call.entry, call]));
	const best = new Map<string, number>();
	for (const { source, role, item } of entries) {
		if (!source) continue;
		const key = `${item.turnId}:${role}`;
		best.set(key, Math.max(best.get(key) ?? 0, RANK[source]));
	}

	const ordinals = new Map<string, number>();

	return entries.flatMap((entry) => {
		const { source, role, item } = entry;
		const call = byEntry.get(entry);

		if (call) {
			const finished = call.output !== undefined && !call.output.startsWith("Script ");
			const hidden = call.covered || (finished && item.kind !== "plan" && itemTurns.has(item.turnId));
			return hidden ? [] : [finishCall(call).item];
		}
		if (!source) return [item];
		if (RANK[source] < (best.get(`${item.turnId}:${role}`) ?? 0)) return [];
		if (role === "web" && itemTurns.has(item.turnId)) return [];

		const key = `${item.turnId}:${role}`;
		const ordinal = ordinals.get(key) ?? 0;
		ordinals.set(key, ordinal + 1);
		return [{ ...item, id: `${key}:${ordinal}` }];
	});
}
