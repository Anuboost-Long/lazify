import type { ChatItem, FileChange, ToolStatus } from "@/shared/lib/agents/chat/contract";

import {
	array,
	cap,
	fileChange,
	isObject,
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

export interface Subagent {
	toolUseId: string;
	lines: Line[];
}

const INJECTED =
	/^<(local-command-caveat|system-reminder|task-notification|bash-stdout|bash-stderr|command-contents|ide_[a-z_]+|teammate-message|user-memory-input)[\s>]/;
const INTERRUPTED = "[Request interrupted by user";
const FILE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);

const blocksOf = (record: Json) => array(object(record.message).content).map(object);

function typedText(raw: string): string | null {
	const text = raw.replace(/<pasted_content id="([^"]*)">\n?([\s\S]*?)\n?<\/pasted_content id="\1">/g, "$2").trim();
	if (!text || INJECTED.test(text) || text.startsWith("<local-command-stdout>")) return null;

	const command = /<command-name>([\s\S]*?)<\/command-name>/.exec(text);
	if (command && text.startsWith("<command-")) {
		const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1] ?? "";
		return `${command[1]} ${args}`.trim();
	}

	const shell = /^<bash-input>([\s\S]*?)<\/bash-input>$/.exec(text);
	return shell ? `!${shell[1]}` : text;
}

function isHidden(record: Json) {
	const origin = string(object(record.origin).kind);
	return (
		Boolean(record.isMeta || record.isCompactSummary || record.isVisibleInTranscriptOnly) ||
		(origin !== "" && origin !== "human")
	);
}

function prompt(record: Json): { text: string; attachments?: string[] } | null {
	const attachment = object(record.attachment);
	const queued = record.type === "attachment" && attachment.type === "queued_command";
	if (queued) {
		if (attachment.commandMode !== "prompt" || attachment.isMeta || object(attachment.origin).kind !== "human")
			return null;
	} else if (record.type !== "user" || isHidden(record)) return null;

	const content = queued ? attachment.prompt : object(record.message).content;
	const blocks = typeof content === "string" ? [{ type: "text", text: content }] : array(content).map(object);
	const images = blocks.filter((block) => block.type === "image").length;
	const text = blocks
		.filter((block) => block.type === "text" && !string(block.text).startsWith(INTERRUPTED))
		.map((block) => typedText(string(block.text)))
		.filter(Boolean)
		.join("\n");

	if (!text && !images) return null;
	return { text, attachments: images ? Array.from({ length: images }, (_, index) => `Image ${index + 1}`) : undefined };
}

export const isClaudeTurnStart = (record: Json) =>
	record.type === "user" && !record.isSidechain && prompt(record) !== null;

function liveChain(lines: Line[], fromStart: boolean): Set<string> {
	const records = lines.map((line) => line.record).filter((record) => record.uuid && !record.isSidechain);
	const indexes = new Map(records.map((record, index) => [string(record.uuid), index]));
	const chain = new Set<string>();
	let index = records.length - 1;

	while (index >= 0) {
		const record = records[index];
		const uuid = string(record.uuid);
		if (chain.has(uuid)) break;
		chain.add(uuid);

		const compacted = record.subtype === "compact_boundary";
		const parent = string(record.parentUuid) || (compacted ? string(record.logicalParentUuid) : "");
		const found = indexes.get(parent);
		if (found !== undefined) index = found;
		else index = fromStart && (parent || compacted) ? index - 1 : -1;
	}

	return chain;
}

function unifiedPatch(patch: unknown) {
	return array(patch)
		.map(object)
		.flatMap((hunk) => [
			`@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`,
			...array(hunk.lines).map(string),
		])
		.join("\n");
}

function changeOf(input: Json, result: Json): FileChange {
	const path = string(result.filePath) || string(input.file_path) || string(input.notebook_path);
	const created = result.type === "create";
	const content = string(result.content) || string(input.content) || string(input.new_source);
	const edits = array(input.edits).length ? array(input.edits).map(object) : [input];
	const body =
		unifiedPatch(result.structuredPatch) ||
		(content
			? replacementHunk("", content).join("\n")
			: edits
					.flatMap((edit) =>
						replacementHunk(
							string(result.oldString) || string(edit.old_string),
							string(result.newString) || string(edit.new_string),
						),
					)
					.join("\n"));

	return fileChange(path, created ? "added" : "modified", body);
}

interface Result {
	block: Json;
	extra: unknown;
}

function statusOf(result: Result | undefined, unfinished: ToolStatus): ToolStatus {
	if (!result) return unfinished;

	const text = textOf(result.block.content);
	if (result.extra === "User rejected tool use" || text.startsWith("The user doesn't want to")) return "declined";
	if (object(result.extra).interrupted === true || text.startsWith(INTERRUPTED)) return "stopped";
	return result.block.is_error || object(result.block.content).error_code ? "failed" : "done";
}

interface Context {
	results: Map<string, Result>;
	items: ChatItem[];
	ordinals: Map<string, number>;
	turnId: string;
	parentId?: string;
}

function toolItem(block: Json, base: Pick<ChatItem, "turnId" | "at" | "parentId">, context: Context): ChatItem {
	const id = string(block.id);
	const name = string(block.name);
	const input = object(block.input);
	const result = context.results.get(id);
	const extra = object(result?.extra);
	const status = statusOf(result, "running");

	if (name === "TodoWrite") return { ...base, id, kind: "plan", steps: planSteps(input.todos) };
	if (FILE_TOOLS.has(name))
		return { ...base, id, kind: "file-change", status, files: [changeOf(input, status === "done" ? extra : {})] };

	const content = object(result?.block.content);
	const output = result
		? cap(string(content.error_code) || string(content.text) || textOf(result.block.content))
		: undefined;
	const argumentText = cap(JSON.stringify(input, null, 2));
	const exitCode = /^(?:Error: )?Exit code (\d+)/.exec(output?.text ?? "")?.[1];

	return {
		...base,
		id,
		kind: "tool",
		status,
		output: output?.text || undefined,
		truncated: output?.truncated || argumentText.truncated,
		tool: {
			kind: block.type === "server_tool_use" && name !== "web_search" ? "other" : toolKind(name),
			name,
			target: targetOf(input),
			input: argumentText.text,
			exitCode: exitCode ? Number(exitCode) : undefined,
			durationMs: typeof extra.durationMs === "number" ? extra.durationMs : undefined,
		},
	};
}

function assistantItems(record: Json, context: Context) {
	const message = object(record.message);
	const base = { turnId: context.turnId, at: time(record.timestamp), parentId: context.parentId };
	const messageId = string(message.id) || string(record.uuid);

	if (record.isApiErrorMessage) {
		context.items.push({
			...base,
			id: string(record.uuid),
			kind: "marker",
			marker: "error",
			...cap(textOf(message.content)),
		});
		return;
	}
	if (message.model === "<synthetic>") return;

	for (const block of blocksOf(record)) {
		const type = string(block.type);
		const ordinal = context.ordinals.get(messageId) ?? 0;
		context.ordinals.set(messageId, ordinal + 1);
		const id = `${messageId}:${ordinal}`;

		if (type === "text") {
			const previous = context.items.at(-1);
			if (!string(block.text).trim()) continue;
			if (previous?.kind === "message" && previous.id.startsWith(`${messageId}:`)) {
				Object.assign(previous, cap(`${previous.text}\n\n${string(block.text)}`));
			} else context.items.push({ ...base, id, kind: "message", role: "assistant", ...cap(string(block.text)) });
		} else if (type === "thinking" || type === "redacted_thinking") {
			const thinking = string(block.thinking);
			context.items.push({ ...base, id, kind: "reasoning", ...(thinking ? cap(thinking) : {}) });
		} else if (type === "tool_use" || type === "server_tool_use") {
			context.items.push(toolItem(block, base, context));
		} else if (!type.endsWith("_tool_result")) {
			context.items.push({ ...base, id, kind: "unsupported", label: type });
		}
	}
}

function recordItems(record: Json, context: Context) {
	const base = { turnId: context.turnId, at: time(record.timestamp), parentId: context.parentId };
	const id = string(record.uuid);

	if (record.type === "assistant") return assistantItems(record, context);

	const typed = prompt(record);
	if (typed && !context.parentId) {
		const { text, truncated } = cap(typed.text);
		context.items.push({
			...base,
			id,
			kind: "message",
			role: "user",
			text,
			truncated,
			attachments: typed.attachments,
			delivery: "accepted",
		});
	} else if (record.type === "user" && textOf(object(record.message).content).startsWith(INTERRUPTED)) {
		context.items.push({ ...base, id, kind: "marker", marker: "interrupted" });
	} else if (record.subtype === "compact_boundary") {
		context.items.push({ ...base, id, kind: "marker", marker: "compacted" });
	} else if (
		record.type !== "user" &&
		record.type !== "system" &&
		record.type !== "attachment" &&
		id &&
		isObject(record.message) &&
		record.message.content
	) {
		context.items.push({ ...base, id, kind: "unsupported", label: string(record.type) });
	}
}

function endsTurn(record: Json, ended: boolean): boolean {
	if (record.type === "assistant") {
		const reason = string(object(record.message).stop_reason);
		return Boolean(record.isApiErrorMessage) || (reason !== "" && reason !== "tool_use" && reason !== "pause_turn");
	}
	if (record.subtype === "turn_duration" || record.subtype === "local_command") return true;
	if (record.type !== "user") return ended;

	const text = textOf(object(record.message).content);
	if (text.startsWith(INTERRUPTED) || text.startsWith("<local-command-stdout>")) return true;
	return isHidden(record) && !blocksOf(record).some((block) => block.type === "tool_result") ? ended : false;
}

function sidechainGroups(lines: Line[], subagents: Subagent[]): Map<string, Json[]> {
	const groups = new Map(subagents.map((agent) => [agent.toolUseId, agent.lines.map((line) => line.record)]));
	const inline = lines.map((line) => line.record).filter((record) => record.isSidechain);
	if (!inline.length) return groups;

	const calls = new Map<string, string>();
	for (const { record } of lines) {
		if (record.isSidechain) continue;
		for (const block of blocksOf(record)) {
			const asked = string(object(block.input).prompt);
			if (block.type === "tool_use" && asked) calls.set(asked, string(block.id));
		}
	}

	const owners = new Map<string, string>();
	for (const record of inline) {
		const owner = owners.get(string(record.parentUuid)) ?? calls.get(textOf(object(record.message).content));
		if (!owner) continue;
		owners.set(string(record.uuid), owner);
		groups.set(owner, [...(groups.get(owner) ?? []), record]);
	}

	return groups;
}

export function claudeItems(lines: Line[], subagents: Subagent[] = [], fromStart = true): Parsed {
	const unique = [...new Map(lines.map((line) => [string(line.record.uuid) || `@${line.offset}`, line])).values()];
	const chain = liveChain(unique, fromStart);
	const groups = sidechainGroups(unique, subagents);
	const results = new Map<string, Result>();

	for (const record of [...unique.map((line) => line.record), ...[...groups.values()].flat()]) {
		if (record.type === "system") continue;
		for (const block of blocksOf(record)) {
			if (string(block.type).endsWith("tool_result")) {
				results.set(string(block.tool_use_id), { block, extra: record.toolUseResult });
			}
		}
	}

	const liveMessages = new Set(
		unique.filter((line) => chain.has(string(line.record.uuid))).map((line) => string(object(line.record.message).id)),
	);
	liveMessages.delete("");
	const isLiveMessage = (record: Json) =>
		chain.has(string(record.uuid)) || liveMessages.has(string(object(record.message).id));
	const liveCalls = new Set(
		unique
			.filter((line) => isLiveMessage(line.record))
			.flatMap((line) => blocksOf(line.record).map((block) => string(block.id))),
	);
	liveCalls.delete("");
	const resultRecords = new Set(
		unique
			.filter((line) => blocksOf(line.record).some((block) => liveCalls.has(string(block.tool_use_id))))
			.map((line) => string(line.record.uuid)),
	);
	const isLive = (record: Json) =>
		isLiveMessage(record) ||
		(record.type === "attachment" &&
			(chain.has(string(record.parentUuid)) || resultRecords.has(string(record.parentUuid))));

	const context: Context = { results, items: [], ordinals: new Map(), turnId: "" };
	let ended = true;

	for (const { record } of unique) {
		if (record.isSidechain || !isLive(record)) continue;
		if (!context.turnId || isClaudeTurnStart(record)) context.turnId = string(record.uuid);

		const before = context.items.length;
		recordItems(record, context);
		ended = prompt(record) ? false : endsTurn(record, ended);

		for (const item of context.items.slice(before)) {
			const nested = groups.get(item.id);
			if (!nested) continue;
			const inner: Context = { ...context, items: context.items, parentId: item.id };
			for (const child of nested) recordItems(child, inner);
		}
	}

	return { items: settle(context.items, context.turnId, ended), ended };
}
