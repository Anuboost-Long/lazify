import { fileStat, listFolder, readFileSlice, readTextFile } from "@/platform/folders";
import { agentHomes } from "@/shared/lib/agents/accounts-store";
import type { ChatItem, ConversationKey, TranscriptReader } from "@/shared/lib/agents/chat/contract";

import { claudeItems, isClaudeTurnStart, type Subagent } from "./claude";
import { codexItems, isCodexTurnStart } from "./codex";
import { isObject, type Line, object, string } from "./common";

const NEWLINE = 10;
const CHUNK_BYTES = 256 * 1024;
const PAGE_TURNS = 10;
const PAGE_BYTES = 1024 * 1024;
const PAGE_LIMIT = 4 * 1024 * 1024;
const SUBAGENT_BYTES = 256 * 1024;
const PRINT_BYTES = 256;

export async function transcriptFile(key: ConversationKey, projectPath: string): Promise<string | null> {
	const { agentId, accountId, sessionId } = key;
	if (!/^[\w-]+$/.test(sessionId) || (agentId !== "claude" && agentId !== "codex")) return null;

	const home = (await agentHomes(agentId)).find((candidate) => candidate.accountId === accountId);
	if (!home) return null;

	if (agentId === "claude") {
		const folder = `${home.folder}/projects/${projectPath.replace(/[^a-zA-Z0-9]/g, "-")}`;
		const found = (await listFolder(folder)).find((entry) => entry.name === `${sessionId}.jsonl`);
		return found?.path ?? null;
	}

	return findRollout(`${home.folder}/sessions`, `-${sessionId}.jsonl`, 0);
}

async function findRollout(folder: string, suffix: string, depth: number): Promise<string | null> {
	const entries = (await listFolder(folder)).sort((a, b) => b.name.localeCompare(a.name));

	for (const entry of entries) {
		if (entry.kind === "file" && entry.name.endsWith(suffix)) return entry.path;
		if (entry.kind === "folder" && depth < 3) {
			const found = await findRollout(entry.path, suffix, depth + 1);
			if (found) return found;
		}
	}

	return null;
}

function join(first: Uint8Array, second: Uint8Array) {
	const joined = new Uint8Array(first.length + second.length);
	joined.set(first);
	joined.set(second, first.length);
	return joined;
}

function parseRecord(line: string): Line["record"] | null {
	try {
		const value: unknown = JSON.parse(line);
		return isObject(value) ? value : null;
	} catch {
		return null;
	}
}

function parseLines(bytes: Uint8Array, offset: number): Line[] {
	const decoder = new TextDecoder();
	const lines: Line[] = [];
	let from = 0;

	for (let to = bytes.indexOf(NEWLINE); to >= 0; to = bytes.indexOf(NEWLINE, from)) {
		const record = parseRecord(decoder.decode(bytes.subarray(from, to)));
		if (record) lines.push({ offset: offset + from, record });
		from = to + 1;
	}

	return lines;
}

async function completeEnd(file: string, size: number): Promise<number> {
	for (let to = size; to > 0; to -= CHUNK_BYTES) {
		const from = Math.max(0, to - CHUNK_BYTES);
		const found = (await readFileSlice(file, from, to - from)).lastIndexOf(NEWLINE);
		if (found >= 0) return from + found + 1;
	}

	return 0;
}

async function readPage(file: string, until: number, isTurnStart: (record: Line["record"]) => boolean) {
	let lines: Line[] = [];
	let pending: Uint8Array = new Uint8Array();
	let position = until;
	let start = until;
	let size = CHUNK_BYTES;
	let turns = 0;

	while (position > 0) {
		const from = Math.max(0, position - size);
		pending = join(await readFileSlice(file, from, position - from), pending);
		position = from;

		const cut = from === 0 ? 0 : pending.indexOf(NEWLINE) + 1;
		if (from > 0 && (cut === 0 || cut === pending.length)) {
			size *= 2;
			continue;
		}

		size = CHUNK_BYTES;
		const found = parseLines(pending.subarray(cut), from + cut);
		turns += found.filter((line) => isTurnStart(line.record)).length;
		lines = [...found, ...lines];
		pending = pending.slice(0, cut);
		start = from + cut;

		const read = until - start;
		if (turns >= PAGE_TURNS || (turns > 0 && read >= PAGE_BYTES) || read >= PAGE_LIMIT) break;
	}

	return { lines, start };
}

async function fingerprint(file: string, end: number): Promise<string> {
	const length = Math.min(PRINT_BYTES, end);
	const [head, tail] = await Promise.all([readFileSlice(file, 0, length), readFileSlice(file, end - length, length)]);
	return `${head.join()}|${tail.join()}`;
}

interface SubagentFile extends Subagent {
	size: number;
}

async function readSubagents(file: string, lines: Line[], cache: Map<string, SubagentFile>): Promise<boolean> {
	const calls = new Set(
		lines.flatMap(({ record }) => {
			const content = object(record.message).content;
			return Array.isArray(content) ? content.map((block) => string(object(block).id)).filter(Boolean) : [];
		}),
	);
	const entries = await listFolder(`${file.replace(/\.jsonl$/, "")}/subagents`);
	let changed = false;

	for (const entry of entries) {
		if (!entry.name.endsWith(".jsonl")) continue;

		const known = cache.get(entry.path);
		if (known?.size === entry.size) continue;

		let toolUseId = known?.toolUseId;
		if (!toolUseId) {
			try {
				const meta: unknown = JSON.parse((await readTextFile(entry.path.replace(/\.jsonl$/, ".meta.json"))) ?? "{}");
				toolUseId = string(object(meta).toolUseId);
			} catch {
				continue;
			}
		}
		if (!toolUseId || !calls.has(toolUseId)) continue;

		const from = Math.max(0, entry.size - SUBAGENT_BYTES);
		const bytes = await readFileSlice(entry.path, from, entry.size - from);
		const cut = from === 0 ? 0 : bytes.indexOf(NEWLINE) + 1;
		cache.set(entry.path, { toolUseId, size: entry.size, lines: parseLines(bytes.subarray(cut), from + cut) });
		changed = true;
	}

	return changed;
}

export function openTranscript(agentId: string, file: string): TranscriptReader {
	const codex = agentId === "codex";
	const isTurnStart = codex ? isCodexTurnStart : isClaudeTurnStart;
	const subagents = new Map<string, SubagentFile>();
	let lines: Line[] = [];
	let start = 0;
	let end = 0;
	let seen: { size: number; modifiedMs: number; print: string } | null = null;
	let items: ChatItem[] = [];
	let serialized: string[] = [];
	let ended = true;
	let queue: Promise<unknown> = Promise.resolve();

	function inTurn<T>(task: () => Promise<T>): Promise<T> {
		const next = queue.then(task);
		queue = next.catch(() => undefined);
		return next;
	}

	function rebuild(): boolean {
		const first = start > 0 ? lines.findIndex((line) => isTurnStart(line.record)) : 0;
		const whole = lines.slice(Math.max(0, first));
		const parsed = codex ? codexItems(whole) : claudeItems(whole, [...subagents.values()], start === 0);
		const next = parsed.items.map((item) => JSON.stringify(item));
		const previous = new Map(serialized.map((text, index) => [text, items[index]]));
		const changed = next.length !== serialized.length || next.some((text, index) => text !== serialized[index]);
		const turnChanged = ended !== parsed.ended;

		ended = parsed.ended;
		if (changed) {
			items = parsed.items.map((item, index) => previous.get(next[index]) ?? item);
			serialized = next;
		}

		return changed || turnChanged;
	}

	function forget() {
		subagents.clear();
		lines = [];
		start = 0;
		end = 0;
		seen = null;
	}

	async function refresh(): Promise<boolean> {
		let stats;
		try {
			stats = await fileStat(file);
		} catch {
			forget();
			return rebuild();
		}

		const { size, modifiedMs } = stats;
		const appended = !seen || size !== seen.size || modifiedMs !== seen.modifiedMs;
		if (appended) {
			if (seen && (size < end || (await fingerprint(file, end)) !== seen.print)) forget();

			if (!seen) {
				end = await completeEnd(file, size);
				({ lines, start } = await readPage(file, end, isTurnStart));
			} else if (size > end) {
				const bytes = await readFileSlice(file, end, size - end);
				const complete = bytes.lastIndexOf(NEWLINE) + 1;
				lines = [...lines, ...parseLines(bytes.subarray(0, complete), end)];
				end += complete;
			}

			seen = { size, modifiedMs, print: await fingerprint(file, end) };
		}

		const delegated = !codex && (await readSubagents(file, lines, subagents));
		return appended || delegated ? rebuild() : false;
	}

	async function loadEarlier(): Promise<void> {
		if (start === 0) return;
		const page = await readPage(file, start, isTurnStart);
		lines = [...page.lines, ...lines];
		start = page.start;
		if (!codex) await readSubagents(file, lines, subagents);
		rebuild();
	}

	return {
		get items() {
			return items;
		},
		get hasEarlier() {
			return start > 0;
		},
		get lastTurnEnded() {
			return ended;
		},
		refresh: () => inTurn(refresh),
		loadEarlier: () => inTurn(loadEarlier),
	};
}
