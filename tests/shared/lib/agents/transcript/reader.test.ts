import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

const read = vi.hoisted(() => ({ bytes: 0, home: "" }));

vi.mock("@/platform/folders", async () => {
	const { nodeFolders } = await import("../../../../platform/node-folders");
	return {
		fileStat: nodeFolders.stat,
		listFolder: (path: string) => nodeFolders.list(path).catch(() => []),
		readTextFile: (path: string) => nodeFolders.readText(path).catch(() => null),
		readFileSlice: (path: string, offset: number, length: number) => {
			read.bytes += length;
			return nodeFolders.readBytes(path, { offset, length });
		},
	};
});
vi.mock("@/shared/lib/agents/accounts-store", () => ({
	agentHomes: async () => [{ accountId: "default", folder: read.home }],
}));

import { openTranscript, transcriptFile } from "@/shared/lib/agents/transcript";
import { assistant, jsonl, startChain, text, use, user } from "./records";

let folder = "";
let file = "";

beforeEach(async () => {
	startChain();
	read.bytes = 0;
	folder = await mkdtemp(join(tmpdir(), "transcript-"));
	read.home = folder;
	file = join(folder, "session.jsonl");
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const turn = (index: number, size = 0) => [
	user(`u${index}`, `Ask ${index} ${"é".repeat(size)}`),
	assistant(`a${index}`, `m${index}`, text(`Reply ${index}`), "end_turn"),
];

const turns = (count: number, size = 0) => Array.from({ length: count }, (_, index) => turn(index, size)).flat();

it("opens a 10 MB file from the end and pages back to the start", async () => {
	await writeFile(file, jsonl(turns(200, 26_000)));
	const reader = openTranscript("claude", file);
	expect(reader.items).toEqual([]);

	expect(await reader.refresh()).toBe(true);
	expect(read.bytes).toBeLessThan(2 * 1024 * 1024);
	expect(reader.hasEarlier).toBe(true);
	expect(reader.items[0]).toMatchObject({ role: "user" });
	expect(reader.items.at(-1)).toMatchObject({ text: "Reply 199" });

	const newest = reader.items.at(-1);
	while (reader.hasEarlier) await reader.loadEarlier();
	expect(reader.items).toHaveLength(400);
	expect(reader.items.at(-1)).toBe(newest);
	expect(reader.items[0]).toMatchObject({ text: `Ask 0 ${"é".repeat(26_000)}` });
});

it("reads one line larger than a chunk", async () => {
	await writeFile(file, jsonl(turns(1, 400_000)));
	const reader = openTranscript("claude", file);
	await reader.refresh();

	expect(reader.items).toHaveLength(2);
	expect(reader.hasEarlier).toBe(false);
});

it("waits for a half-written line and skips a bad one", async () => {
	const [ask, reply] = turn(0);
	const line = JSON.stringify(reply);
	await writeFile(file, `${jsonl([ask])}not json\n${line.slice(0, 20)}`);
	const reader = openTranscript("claude", file);
	await reader.refresh();
	expect(reader.items).toHaveLength(1);
	expect(reader.lastTurnEnded).toBe(false);

	const before = reader.items;
	expect(await reader.refresh()).toBe(false);
	await appendFile(file, `${line.slice(20)}\n`);
	expect(await reader.refresh()).toBe(true);
	expect(reader.items[0]).toBe(before[0]);
	expect(reader.items).toHaveLength(2);
	expect(reader.lastTurnEnded).toBe(true);

	await appendFile(file, jsonl([{ type: "mode", mode: "normal" }]));
	expect(await reader.refresh()).toBe(false);
});

it("starts again when the file is replaced, even by a longer one, or removed", async () => {
	await writeFile(file, jsonl(turns(1)));
	const reader = openTranscript("claude", file);
	await reader.refresh();

	startChain();
	await writeFile(file, jsonl([user("n1", "A different and much longer conversation".repeat(20))]));
	await reader.refresh();
	expect(reader.items).toHaveLength(1);
	expect(reader.items[0].id).toBe("n1");

	await rm(file);
	expect(await reader.refresh()).toBe(true);
	expect(reader.items).toEqual([]);
});

it("nests a subagent file under its call and notices when it grows", async () => {
	await writeFile(file, jsonl([user("u1", "Go"), assistant("a1", "m1", use("t1", "Agent", { prompt: "p" }))]));
	const agents = join(folder, "session", "subagents");
	await mkdir(agents, { recursive: true });
	await writeFile(join(agents, "agent-x.meta.json"), JSON.stringify({ toolUseId: "t1" }));
	const side = (value: object) => jsonl([{ ...value, isSidechain: true }]);
	await writeFile(join(agents, "agent-x.jsonl"), side(assistant("s1", "m8", text("Looking"), "tool_use")));

	const reader = openTranscript("claude", file);
	await reader.refresh();
	expect(reader.items.at(-1)).toMatchObject({ text: "Looking", parentId: "t1" });

	await appendFile(join(agents, "agent-x.jsonl"), side(assistant("s2", "m9", text("Found"), "end_turn")));
	expect(await reader.refresh()).toBe(true);
	expect(reader.items.at(-1)).toMatchObject({ text: "Found", parentId: "t1" });
	expect(await reader.refresh()).toBe(false);
});

it("finds a session's file under its account", async () => {
	const claude = join(folder, "projects", "-Users-me-my-app");
	const codex = join(folder, "sessions", "2026", "12", "25");
	await mkdir(claude, { recursive: true });
	await mkdir(codex, { recursive: true });
	await writeFile(join(claude, "abc.jsonl"), "");
	await writeFile(join(codex, "rollout-2026-12-25T10-00-00-def.jsonl"), "");
	const key = { accountId: "default", agentId: "claude", sessionId: "abc" };

	expect(await transcriptFile(key, "/Users/me/my.app")).toBe(join(claude, "abc.jsonl"));
	expect(await transcriptFile({ ...key, agentId: "codex", sessionId: "def" }, "/x")).toContain("-def.jsonl");
	expect(await transcriptFile({ ...key, sessionId: "../abc" }, "/Users/me/my.app")).toBeNull();
	expect(await transcriptFile({ ...key, accountId: "other" }, "/Users/me/my.app")).toBeNull();
	expect(await transcriptFile({ ...key, sessionId: "missing" }, "/Users/me/my.app")).toBeNull();
});
