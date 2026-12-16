import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { appFolders, nodeFolders } from "../../../../platform/node-folders";

let home: string;
let data: string;
vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));
vi.mock("@/platform/exec", () => ({ environmentVariable: async () => home }));
vi.mock("@/shared/lib/agents/claude-usage-api", () => ({ getClaudeUtilization: async () => null }));
vi.mock("@/shared/lib/agents/codex-usage-api", () => ({ getCodexRateLimit: async () => null }));

const tmpRoot = os.tmpdir();
let tick = Date.parse("2026-10-10T00:00:00Z");
const D1 = "2026-10-07",
	D2 = "2026-10-08";
const ts = (day: string, h = 10) => `${day}T${String(h).padStart(2, "0")}:00:00.000Z`;

const claudeLine = (id: string | undefined, day: string, total: number, h = 10) =>
	JSON.stringify({
		type: "assistant",
		timestamp: ts(day, h),
		message: { ...(id ? { id } : {}), usage: { input_tokens: total } },
	}) + "\n";
const codexLine = (day: string, o: { cum?: number; last?: number; h?: number }) =>
	JSON.stringify({
		timestamp: ts(day, o.h ?? 10),
		payload: {
			type: "token_count",
			info: {
				...(o.cum !== undefined ? { total_token_usage: { total_tokens: o.cum, input_tokens: o.cum } } : {}),
				...(o.last !== undefined ? { last_token_usage: { total_tokens: o.last, input_tokens: o.last } } : {}),
			},
		},
	}) + "\n";

const claudeFile = (name: string) => `${home}/.claude/projects/-p/${name}.jsonl`;
const codexFile = (name: string) => `${home}/.codex/sessions/2026/10/08/${name}.jsonl`;
function put(file: string, text: string) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, text);
	tick += 60_000;
	fs.utimesSync(file, new Date(tick), new Date(tick));
}
async function usage(ids: string[], cold = true) {
	if (cold) vi.resetModules();
	const { getAgentUsage } = await import("@/shared/lib/agents/agent-usage");
	return getAgentUsage(undefined, ids);
}
const total = async (id: string, cold = true) => (await usage([id], cold)).agents[0].allTime.total;
const store = () => JSON.parse(fs.readFileSync(data + "/agent-usage-corrected-v4.json", "utf8"));

beforeEach(() => {
	// Everything lives in a fresh directory under the OS temp folder, never a default location.
	home = fs.realpathSync(fs.mkdtempSync(path.join(tmpRoot, "usage-review-")));
	data = appFolders.data = home + "/Chain App";
	fs.mkdirSync(data);
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

it("U1 a shrunk Claude transcript keeps its retired message IDs, and a returning ID replaces its archived copy even when smaller", async () => {
	put(claudeFile("a"), claudeLine("m1", D1, 100) + claudeLine("m2", D1, 50) + claudeLine("m3", D2, 70));
	expect(await total("claude")).toBe(220);
	put(claudeFile("a"), claudeLine("m3", D2, 70)); // rewritten smaller
	expect(await total("claude")).toBe(220); // m1, m2 retained from the archive
	expect(await total("claude")).toBe(220); // cold reload agrees
	put(claudeFile("a"), claudeLine("m3", D2, 70) + claudeLine("m1", D1, 40)); // m1 returns with a lower final usage
	expect(await total("claude")).toBe(70 + 40 + 50);
	const archived = Object.keys(store().removedClaude?.["claude:default"] ?? {});
	expect(archived).toEqual(["id:m2"]); // returned ID leaves the archive
});

it("U2 retains anonymous observations on missing days as estimates", async () => {
	put(claudeFile("a"), claudeLine(undefined, D1, 100) + claudeLine(undefined, D1, 50) + claudeLine("m3", D2, 70));
	expect(await total("claude")).toBe(220);
	put(claudeFile("a"), claudeLine("m3", D2, 70));
	const after = await total("claude");
	expect(after).toBe(220);
	expect((await usage(["claude"])).agents[0]).toMatchObject({ uncertain: true, allTime: { total: 220 } });
});

it("U3 a rewrite that keeps the final 4 KB and then grows reparses early edits", async () => {
	const filler = Array.from({ length: 80 }, (_, i) => claudeLine(`k${i}`, D1, 1000 + i)).join("");
	put(claudeFile("a"), claudeLine("early", D1, 111) + filler);
	const before = await total("claude");
	const edited = claudeLine("early", D1, 999) + filler; // same length, same tail
	expect(Buffer.byteLength(claudeLine("early", D1, 111))).toBe(Buffer.byteLength(claudeLine("early", D1, 999)));
	put(claudeFile("a"), edited + claudeLine("new", D2, 5));
	const after = await total("claude");
	expect(after).toBe(before - 111 + 999 + 5);
});

it("U4 the same Claude message in a moved/copied transcript is counted once, and survives deleting the original", async () => {
	const body = claudeLine("m1", D1, 100) + claudeLine("m2", D2, 40);
	put(claudeFile("a"), body);
	put(claudeFile("copy"), body);
	expect(await total("claude")).toBe(140);
	fs.rmSync(claudeFile("a"));
	expect(await total("claude")).toBe(140);
	fs.rmSync(claudeFile("copy"));
	expect(await total("claude")).toBe(140); // deleted files keep their ledger
});

it("U5 Codex cumulative file rewritten without its earliest days preserves the missing days", async () => {
	put(codexFile("r"), codexLine(D1, { cum: 100, last: 100 }) + codexLine(D2, { cum: 250, last: 150 }));
	expect(await total("codex")).toBe(250);
	put(codexFile("r"), codexLine(D2, { cum: 250, last: 150 }));
	const after = await total("codex");
	expect(after).toBe(250);
	expect(await total("codex")).toBe(250);
});

it("U6 Codex repeated limit updates, a reset, and a delta without a per-turn record are each counted once", async () => {
	put(
		codexFile("r"),
		codexLine(D2, { cum: 100, last: 100 }) +
			codexLine(D2, { cum: 100, last: 100, h: 11 }) + // repeat, no new usage
			codexLine(D2, { cum: 160, h: 12 }) + // delta only: 60
			codexLine(D2, { cum: 30, last: 30, h: 13 }),
	); // reset to a lower balance: counts the new turn
	expect(await total("codex")).toBe(100 + 60 + 30);
});

it("U7 the same Codex rollout copied to a second path is matched conservatively without rollout metadata", async () => {
	const body = codexLine(D2, { cum: 100, last: 100 }) + codexLine(D2, { cum: 160, last: 60, h: 11 });
	put(codexFile("r"), body);
	put(codexFile("copy"), body);
	const t = await total("codex");
	expect(t).toBe(160);
	expect((await usage(["codex"])).agents[0].uncertain).toBe(true);
});

it("U8 a new Codex file whose first event has a carried balance and no per-turn record uses the balance as a baseline", async () => {
	put(codexFile("old"), codexLine(D1, { cum: 250, last: 250 }));
	put(codexFile("resumed"), codexLine(D2, { cum: 250 })); // carried balance, nothing new happened
	const t = await total("codex");
	expect(t).toBe(250);
});

it("U9 an overlapping legacy day is shown beside, never added to, the corrected total, and bare days stay unassigned", async () => {
	put(claudeFile("a"), claudeLine("m1", D2, 700));
	const bare = (n: number) => ({ input: n, output: 0, cacheWrite: 0, cacheRead: 0, messages: 1, total: n });
	fs.writeFileSync(
		data + "/agent-usage-days.json",
		JSON.stringify({ agents: { claude: { [D2]: bare(12_860_000), "2026-09-01": bare(5000) } } }),
	);
	const report = await usage(["claude"]);
	const legacy = report.legacyOnly ?? [];
	expect(report.agents[0].allTime.total).toBe(700);
	const unknown = legacy.find((g) => g.accountId === null)!;
	expect(unknown.days.find((d) => d.date === D2)).toMatchObject({ total: 12_860_000, overlap: true });
	expect(unknown.days.find((d) => d.date === "2026-09-01")?.overlap).toBeUndefined();
});

it("U10 an unreadable or newer corrected store is left byte-for-byte alone and recovery history persists", async () => {
	put(claudeFile("a"), claudeLine("m1", D1, 100));
	for (const garbage of ["{not json", JSON.stringify({ version: 5, agents: {} })]) {
		fs.writeFileSync(data + "/agent-usage-corrected-v4.json", garbage);
		expect(await total("claude")).toBe(100); // still scans from the transcripts
		expect(fs.readFileSync(data + "/agent-usage-corrected-v4.json", "utf8")).toBe(garbage);
	}
	fs.rmSync(claudeFile("a"));
	expect((await usage(["claude"])).agents[0]).toMatchObject({ persistence: "recovery", allTime: { total: 100 } });
});

it("U11 the corrected store keeps removed IDs forever until they return: size grows with every shrink", async () => {
	let text = "";
	for (let i = 0; i < 200; i++) text += claudeLine(`gone${i}`, D1, 10);
	put(claudeFile("a"), text + claudeLine("keep", D2, 1));
	await total("claude");
	put(claudeFile("a"), claudeLine("keep", D2, 1));
	await total("claude");
	expect(Object.keys(store().removedClaude["claude:default"])).toHaveLength(200);
});

it("U12 a named profile's retired IDs are scoped to its own key and not shared with Default", async () => {
	fs.writeFileSync(
		data + "/agent-accounts.json",
		JSON.stringify({ accounts: [{ id: "work", label: "Work", createdAt: "2026-01-01" }], activeId: "default" }),
	);
	const work = data + "/agent-accounts/work/claude/projects/-p/work.jsonl";
	put(work, claudeLine("m1", D1, 3));
	put(claudeFile("a"), claudeLine("m1", D1, 100) + claudeLine("m2", D1, 50));
	await usage(["claude"]);
	put(claudeFile("a"), claudeLine("m2", D1, 50));
	put(work, "");
	expect((await usage(["claude"])).agents.map((a) => a.allTime.total)).toEqual([150, 3]);
	expect(Object.keys(store().removedClaude).sort()).toEqual(["claude:default", "claude:work"]);
});

const meta = (id: string) => JSON.stringify({ type: "session_meta", payload: { id } }) + "\n";
it("matches real-shaped rollout copies across append, deletion and reload without collapsing distinct IDs or accounts", async () => {
	put(
		data + "/agent-accounts.json",
		JSON.stringify({ accounts: [{ id: "work", label: "Work" }], activeId: "default" }),
	);
	const first = codexLine(D1, { cum: 40, last: 40 });
	const next = codexLine(D2, { cum: 55, last: 15 });
	put(codexFile("a"), meta("a") + first);
	put(codexFile("copy"), meta("a") + first);
	put(codexFile("other"), meta("b") + first);
	put(data + "/agent-accounts/work/codex/sessions/a.jsonl", meta("a") + first);
	expect((await usage(["codex"])).agents.map((a) => a.allTime.total)).toEqual([80, 40]);
	put(codexFile("copy"), meta("a") + first + next);
	const { getAgentUsage } = await import("@/shared/lib/agents/agent-usage");
	const [main, work] = (await getAgentUsage(ts(D1), ["codex"])).agents;
	expect(main.allTime.total).toBe(95);
	expect(main.session.total).toBe(95);
	expect(main.uncertain).toBeUndefined();
	expect(work.session.total).toBe(40);
	fs.unlinkSync(codexFile("copy"));
	expect((await usage(["codex"])).agents.map((a) => a.allTime.total)).toEqual([95, 40]);
	expect((await getAgentUsage(ts(D1), ["codex"])).agents[0].session.total).toBe(80);
});

it("keeps both incompatible ledgers untouched and signals volatile history", async () => {
	const primary = data + "/agent-usage-corrected-v4.json";
	const recovery = data + "/agent-usage-corrected-v4-recovery.json";
	put(primary, "{");
	put(recovery, '{"version":9}');
	put(claudeFile("x"), claudeLine("x", D2, 42));
	expect((await usage(["claude"])).agents[0].persistence).toBe("volatile");
	fs.unlinkSync(claudeFile("x"));
	expect(await total("claude", false)).toBe(42);
	expect(fs.readFileSync(primary, "utf8")).toBe("{");
	expect(fs.readFileSync(recovery, "utf8")).toBe('{"version":9}');
});

it("excludes unanchored resets, preserving only subsequent deltas", async () => {
	put(
		codexFile("x"),
		meta("x") +
			codexLine(D1, { cum: 200 }) +
			codexLine(D1, { cum: 220, h: 11 }) +
			codexLine(D2, { cum: 50 }) +
			codexLine(D2, { cum: 60, h: 11 }),
	);
	expect((await usage(["codex"])).agents[0]).toMatchObject({ uncertain: true, allTime: { total: 30 } });
});

it("does not reintroduce a v1 cumulative-only day when upgrading the corrected store", async () => {
	const path = codexFile("v1");
	put(path, meta("v1") + codexLine(D1, { cum: 250 }));
	await usage(["codex"]);
	const old = store();
	const file = old.agents["codex:default"][path];
	delete file.baselineDays;
	delete file.codexEvents;
	file.codexParserVersion = 1;
	file.daily[D1] = { input: 250, output: 0, cacheRead: 0, cacheWrite: 0, total: 250, messages: 1 };
	put(data + "/agent-usage-corrected-v4.json", JSON.stringify(old));
	expect((await usage(["codex"])).agents[0]).toMatchObject({ uncertain: true, allTime: { total: 0 } });
	expect(store().agents["codex:default"][path].unresolved[D1].total).toBe(250);
	fs.unlinkSync(path);
	expect(await total("codex")).toBe(0);
});

it("matches copied anonymous readings and never revives a superseded day after repeated rewrites", async () => {
	const body = claudeLine(undefined, D1, 100) + claudeLine(undefined, D1, 50);
	put(claudeFile("a"), body);
	put(claudeFile("b"), body);
	expect(await total("claude")).toBe(150);
	for (const path of [claudeFile("a"), claudeFile("b")]) put(path, claudeLine(undefined, D1, 10));
	expect(await total("claude")).toBe(10);
	for (const path of [claudeFile("a"), claudeFile("b")]) put(path, "");
	expect((await usage(["claude"])).agents[0]).toMatchObject({ uncertain: true, allTime: { total: 10 } });
	expect(await total("claude")).toBe(10);
});

it("protects newer parser records even in a v4 envelope", async () => {
	put(codexFile("newer"), meta("x") + codexLine(D1, { cum: 42, last: 42 }));
	await usage(["codex"]);
	const ledger = store();
	ledger.agents["codex:default"][codexFile("newer")].codexParserVersion = 99;
	const path = data + "/agent-usage-corrected-v4.json";
	put(path, JSON.stringify(ledger));
	expect((await usage(["codex"])).agents[0]).toMatchObject({ persistence: "recovery", allTime: { total: 42 } });
	expect(fs.readFileSync(path, "utf8")).toBe(JSON.stringify(ledger));
	fs.unlinkSync(codexFile("newer"));
	expect(await total("codex")).toBe(42);
});

it.each(["missing", "partial"])(
	"rechecks a parser-2 ledger with a %s baseline index, preserving unrelated aggregate days",
	async (index) => {
		const path = codexFile("migrated");
		const body = meta("migrated") + codexLine(D1, { cum: 250 }) + codexLine(D2, { cum: 70 });
		put(path, body);
		await total("codex");
		const old = store();
		const slice = old.agents["codex:default"][path];
		expect(slice.codexParserVersion).toBe(2);
		delete slice.baselineIndexComplete;
		if (index === "missing") delete slice.baselineDays;
		else slice.baselineDays = { [D2]: true };
		const counts = { input: 250, output: 0, cacheRead: 0, cacheWrite: 0, total: 250, messages: 1 };
		slice.removedCodexDays = { [D1]: counts, "2026-09-01": { ...counts, input: 40, total: 40 } };
		put(data + "/agent-usage-corrected-v4.json", JSON.stringify(old));
		expect(await total("codex")).toBe(40);
		expect(store().agents["codex:default"][path].unresolved[D1].total).toBe(250);
		put(path, body + codexLine(D2, { cum: 85, h: 11 }));
		expect(await total("codex")).toBe(55);
		fs.unlinkSync(path);
		expect(await total("codex")).toBe(55);
	},
);

it("does not restore a hidden retired anonymous reading from an older ledger when the new day disappears", async () => {
	const path = claudeFile("replaced");
	put(path, claudeLine(undefined, D1, 100) + claudeLine(undefined, D1, 50) + claudeLine(undefined, D2, 7));
	expect(await total("claude")).toBe(157);
	const prior = store().agents["claude:default"][path].claudeMessages;
	put(path, claudeLine(undefined, D1, 10));
	expect(await total("claude")).toBe(17);
	const old = store();
	const slice = old.agents["claude:default"][path];
	slice.retiredAnonymous[D1 + ":line:1"] = prior["line:1"];
	slice.retiredAnonymous[D1 + ":line:2"] = prior["line:2"];
	put(data + "/agent-usage-corrected-v4.json", JSON.stringify(old));
	expect(await total("claude")).toBe(17);
	put(path, "");
	expect(await total("claude")).toBe(17);
	expect(await total("claude")).toBe(17);
});

it("retries a failed recovery write, leaving primary bytes intact and restoring only recovery history", async () => {
	const primary = data + "/agent-usage-corrected-v4.json";
	put(primary, "{");
	put(claudeFile("a"), claudeLine("m", D1, 73));
	const write = vi.spyOn(nodeFolders, "writeText").mockRejectedValueOnce(new Error("synthetic write failure"));
	try {
		expect((await usage(["claude"])).agents[0]).toMatchObject({ persistence: "volatile", allTime: { total: 73 } });
		expect(write.mock.calls[0][0]).toBe(data + "/agent-usage-corrected-v4-recovery.json");
		fs.unlinkSync(claudeFile("a"));
		expect((await usage(["claude"], false)).agents[0]).toMatchObject({
			persistence: "recovery",
			allTime: { total: 73 },
		});
		expect(await total("claude")).toBe(73);
		expect(fs.readFileSync(primary, "utf8")).toBe("{");
	} finally {
		write.mockRestore();
	}
});

it("expires unchanged named Codex limits through reload and falls back only to that account's budget", async () => {
	vi.useFakeTimers({ toFake: ["Date"] });
	try {
		const start = Date.parse(ts(D1));
		vi.setSystemTime(start);
		put(data + "/agent-accounts.json", JSON.stringify({ accounts: [{ id: "work", label: "Work" }] }));
		put(data + "/agent-token-budgets.json", JSON.stringify({ codex: 100, "codex:work": 400 }));
		const path = data + "/agent-accounts/work/codex/sessions/2026/10/07/quota.jsonl";
		const event = JSON.parse(codexLine(D1, { cum: 20, last: 20 }));
		event.payload.rate_limits = {
			primary: { used_percent: 88, window_minutes: 300, resets_at: start / 1000 + 60 },
			secondary: { used_percent: 33, window_minutes: 10080, resets_at: start / 1000 + 120 },
		};
		put(path, meta("work") + JSON.stringify(event) + "\n");
		const work = async () => (await usage(["codex"])).agents.find((a) => a.accountId === "work")!;
		expect((await work()).rateLimit).toMatchObject({ source: "reported", usedPercent: 88 });
		const read = vi.spyOn(nodeFolders, "readBytes");
		try {
			vi.setSystemTime(start + 60_000);
			expect((await work()).rateLimit).toMatchObject({ source: "reported", usedPercent: 33 });
			vi.setSystemTime(start + 120_000);
			expect((await work()).rateLimit).toMatchObject({ source: "budget", usedPercent: 5 });
			expect(read.mock.calls.some(([file]) => file === path)).toBe(false);
		} finally {
			read.mockRestore();
		}
	} finally {
		vi.useRealTimers();
	}
});

it.each([{ retiredEvents: {} }, { rateLimit: { windows: [null] } }])(
	"isolates an unreadable corrected slice %j and resumes the primary when restored",
	async (damaged) => {
		const path = codexFile("damaged");
		const primary = data + "/agent-usage-corrected-v4.json";
		const recovery = data + "/agent-usage-corrected-v4-recovery.json";
		put(path, meta("a") + codexLine(D1, { cum: 17, last: 17 }));
		expect(await total("codex")).toBe(17);
		const good = store();
		const bad = structuredClone(good);
		Object.assign(bad.agents["codex:default"][path], damaged);
		put(primary, JSON.stringify(bad));
		expect((await usage(["codex"])).agents[0]).toMatchObject({ persistence: "recovery", allTime: { total: 17 } });
		expect(fs.readFileSync(primary, "utf8")).toBe(JSON.stringify(bad));
		put(path, meta("a") + codexLine(D1, { cum: 30, last: 30 }));
		expect(await total("codex")).toBe(30);
		const savedRecovery = fs.readFileSync(recovery, "utf8");
		fs.unlinkSync(path);
		put(primary, JSON.stringify(good));
		const restored = (await usage(["codex"])).agents[0];
		expect(restored.persistence).toBeUndefined();
		expect(restored.allTime.total).toBe(17);
		expect(fs.readFileSync(recovery, "utf8")).toBe(savedRecovery);
	},
);

it.each(["prefix", "tail"])(
	"isolates truncation at the %s read and retries without publishing a partial cursor",
	async (phase) => {
		const primary = claudeFile("changing");
		const work = data + "/agent-accounts/work/claude/projects/-p/work.jsonl";
		put(data + "/agent-accounts.json", JSON.stringify({ accounts: [{ id: "work", label: "Work" }] }));
		const original = claudeLine("shared", D1, 70);
		put(primary, original);
		put(work, claudeLine("shared", D1, 3));
		await usage(["claude"]);
		const before = store().agents["claude:default"][primary];
		put(primary, original + claudeLine("new", D2, 20));
		put(work, claudeLine("shared", D1, 9));
		const read = nodeFolders.readBytes;
		let shrunk = false;
		const spy = vi.spyOn(nodeFolders, "readBytes").mockImplementation((file, options) => {
			if (!shrunk && file === primary && (options?.offset ?? 0) === (phase === "prefix" ? 0 : before.size)) {
				shrunk = true;
				put(primary, claudeLine("shared", D1, 15));
			}
			return read(file, options);
		});
		try {
			const report = await usage(["claude"]);
			expect(shrunk).toBe(true);
			expect(report.agents.map((a) => [a.accountId, a.allTime.total, a.uncertain])).toEqual([
				[undefined, 70, true],
				["work", 9, undefined],
			]);
			expect(store().agents["claude:default"][primary]).toEqual(before);
		} finally {
			spy.mockRestore();
		}
		const retry = await usage(["claude"], false);
		expect(retry.agents.map((a) => [a.allTime.total, a.uncertain])).toEqual([
			[15, undefined],
			[9, undefined],
		]);
		expect((await usage(["claude"])).agents.map((a) => a.allTime.total)).toEqual([15, 9]);
	},
);

it.each(["deleted", "empty", "empty account", "empty cursor"])(
	"keeps recovery history isolated when primary becomes %s",
	async (transition) => {
		const primary = data + "/agent-usage-corrected-v4.json";
		const work = data + "/agent-accounts/work/claude/projects/-p/work.jsonl";
		put(data + "/agent-accounts.json", JSON.stringify({ accounts: [{ id: "work", label: "Work" }] }));
		put(primary, "{");
		put(claudeFile("a"), claudeLine("shared", D1, 11));
		put(work, claudeLine("shared", D1, 41));
		expect((await usage(["claude"])).agents.map((a) => a.allTime.total)).toEqual([11, 41]);
		fs.unlinkSync(work);
		fs.unlinkSync(claudeFile("a"));
		const { emptySlice } = await import("@/shared/lib/agents/usage/cache");
		const empty = JSON.stringify({
			version: 4,
			agents:
				transition === "empty cursor"
					? { "claude:default": { [claudeFile("a")]: emptySlice() } }
					: transition === "empty account"
						? { "claude:default": {} }
						: {},
		});
		if (transition === "deleted") fs.unlinkSync(primary);
		else put(primary, empty);
		const restored = await usage(["claude"]);
		expect(restored.agents.map((a) => [a.allTime.total, a.persistence])).toEqual([
			[11, "recovery"],
			[41, "recovery"],
		]);
		put(work, claudeLine("shared", D1, 6));
		expect((await usage(["claude"])).agents.map((a) => a.allTime.total)).toEqual([11, 6]);
		fs.unlinkSync(work);
		expect((await usage(["claude"])).agents.map((a) => a.allTime.total)).toEqual([11, 6]);
		if (transition === "deleted") expect(fs.existsSync(primary)).toBe(false);
		else expect(fs.readFileSync(primary, "utf8")).toBe(empty);
	},
);

it.each([1_048_575, 1_048_576, 1_048_577, 24_200_000])(
	"verifies a %i-byte prefix once and catches an early rewrite on the next append",
	async (size) => {
		const file = claudeFile("large");
		const first = claudeLine("first", D1, 100);
		const tail = claudeLine("second", D2, 7);
		const bytes = new Uint8Array(size + tail.length * 2).fill(10);
		const encoder = new TextEncoder();
		bytes.set(encoder.encode(first));
		let length = size;
		const publish = () => {
			put(file, "");
			fs.truncateSync(file, length);
		};
		publish();
		const read = nodeFolders.readBytes;
		let volume = 0;
		const spy = vi.spyOn(nodeFolders, "readBytes").mockImplementation(async (target, options) => {
			if (target !== file) return read(target, options);
			const start = options?.offset ?? 0;
			const block = bytes.slice(start, Math.min(length, start + (options?.length ?? length)));
			volume += block.length;
			return block;
		});
		try {
			expect(await total("claude")).toBe(100);
			bytes.set(encoder.encode(tail), length);
			length += tail.length;
			publish();
			volume = 0;
			expect(await total("claude")).toBe(107);
			// One checksum pass over the new bytes, then only the tail for the parser.
			expect(volume).toBe(size + 2 * tail.length);
			bytes.set(encoder.encode(claudeLine("first", D1, 300)));
			bytes.set(encoder.encode(tail), length);
			length += tail.length;
			publish();
			expect(await total("claude")).toBe(307);
		} finally {
			spy.mockRestore();
		}
	},
);

it("skips unchanged metadata but detects a same-size preserved-mtime rewrite on subsequent growth", async () => {
	const file = claudeFile("same");
	put(file, claudeLine("a", D1, 100));
	expect(await total("claude")).toBe(100);
	const stat = fs.statSync(file);
	put(file, claudeLine("a", D1, 300));
	fs.utimesSync(file, stat.atime, stat.mtime);
	expect(await total("claude")).toBe(100);
	put(file, claudeLine("a", D1, 300) + claudeLine("b", D2, 5));
	expect(await total("claude")).toBe(305);
});

it("rejects a same-length change during parsing and retries the last committed Codex cursor", async () => {
	const path = codexFile("unstable");
	const body = meta("rollout") + codexLine(D1, { cum: 10, last: 10 });
	put(path, body);
	expect(await total("codex")).toBe(10);
	const first = store().agents["codex:default"][path];
	put(path, body + codexLine(D2, { cum: 55 }));
	const read = nodeFolders.readBytes;
	const spy = vi.spyOn(nodeFolders, "readBytes").mockImplementation(async (file, options) => {
		const result = await read(file, options);
		if (file === path && options?.offset === first.size) put(path, body + codexLine(D2, { cum: 20 }));
		return result;
	});
	try {
		const report = await usage(["codex"]);
		expect(report.agents[0]).toMatchObject({ uncertain: true, allTime: { total: 10 } });
		expect(store().agents["codex:default"][path]).toEqual(first);
	} finally {
		spy.mockRestore();
	}
	expect(await total("codex")).toBe(20);
	expect(await total("codex")).toBe(20);
});

it("keeps a truncated primary with archived IDs authoritative over unrelated recovery history", async () => {
	const file = claudeFile("zero");
	put(file, claudeLine("one", D1, 11));
	expect(await total("claude")).toBe(11);
	put(file, "");
	expect(await total("claude")).toBe(11);
	const primary = store();
	expect(primary.agents["claude:default"][file].size).toBe(0);
	const recovery = structuredClone(primary);
	recovery.removedClaude["claude:default"]["id:one"].totals.total = 900;
	put(data + "/agent-usage-corrected-v4-recovery.json", JSON.stringify(recovery));
	const row = (await usage(["claude"])).agents[0];
	expect(row.persistence).toBeUndefined();
	expect(row.allTime.total).toBe(11);
});
