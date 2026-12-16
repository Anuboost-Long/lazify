import fs from "node:fs";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { appFolders, nodeFolders } from "../../../../platform/node-folders";
import { makeHome, write } from "../../migration/profile-fixture";

let home: string;
let data: string;
vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));
vi.mock("@/platform/exec", () => ({ environmentVariable: async () => home }));
vi.mock("@/shared/lib/agents/claude-usage-api", () => ({ getClaudeUtilization: async () => null }));
vi.mock("@/shared/lib/agents/codex-usage-api", () => ({ getCodexRateLimit: async () => null }));

const cache = "agent-usage-cache.json";
const days = "agent-usage-days.json";
const budgets = "agent-token-budgets.json";
const date = "2026-10-08";
const timestamp = date + "T10:30:00.000Z";
const totals = (total: number) => ({ input: total, output: 0, cacheWrite: 0, cacheRead: 0, messages: 1, total });
const slice = (total: number) => ({
	size: 512,
	offset: 512,
	mtimeMs: Date.parse(timestamp),
	daily: { [date]: totals(total) },
	hourly: { "2026-10-08T10": totals(total) },
	hourlyFirst: { "2026-10-08T10": timestamp },
	lastActivity: timestamp,
	rateLimit: null,
});
const turn = (input_tokens: number) =>
	JSON.stringify({
		timestamp,
		payload: {
			type: "token_count",
			info: { last_token_usage: { input_tokens } },
		},
	}) + "\n";
const put = (name: string, value: unknown) => write(data, name, JSON.stringify(value));
const read = (name: string) => fs.readFileSync(data + "/" + name, "utf8");

async function reload(ids?: string[]) {
	vi.resetModules();
	const { getAgentUsage } = await import("@/shared/lib/agents/agent-usage");
	return (await getAgentUsage(timestamp, ids)).agents;
}

beforeEach(() => {
	home = makeHome();
	data = appFolders.data = home + "/Chain App";
	fs.mkdirSync(data);
});

afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

it("separates legacy history from corrected data through filtered scans, appends, deletions and cold reloads", async () => {
	const work = data + "/agent-accounts/work";
	const root = home + "/.codex/sessions";
	const named = work + "/codex/sessions";
	const path = "/2026/10/08/rollout-1.jsonl";
	const legacy = {
		codex: {
			[root + path]: slice(10),
			[root + "/deleted.jsonl"]: slice(4),
			[named + path]: slice(20),
			[named + "/deleted.jsonl"]: slice(3),
			[named + "-old/other.jsonl"]: slice(1000),
			[named + "/../other.jsonl"]: slice(2000),
			[data + "/agent-accounts/work-2/codex/sessions/file.jsonl"]: slice(3000),
		},
		claude: {
			[home + "/.claude/projects/-shop/old.jsonl"]: slice(12),
			[work + "/claude/projects/-shop/old.jsonl"]: slice(13),
		},
	};
	const combined = { [date]: totals(500), "2025-01-01": totals(700) };
	put("agent-accounts.json", { accounts: [{ id: "work", label: "Work" }], activeId: "work" });
	put(cache, { version: 3, agents: legacy });
	put(days, { note: "keep", agents: { codex: combined, claude: combined, "codex:work": { "2026-10-01": totals(5) } } });
	put(budgets, { codex: 900, "codex#5h": 60, "custom-aider": 50 });
	write(root, path.slice(1), turn(10) + turn(2));
	write(work, "claude/stats-cache.json", JSON.stringify({ dailyModelTokens: [{ date, tokensByModel: { opus: 15 } }] }));

	const oldDays = read(days),
		oldCache = read(cache);
	const first = await reload(["codex"]);
	expect(first.map((a) => a.allTime.total)).toEqual([12, 0]);
	expect(first.map((a) => a.session.total)).toEqual([12, 0]);
	expect(first[1]).toMatchObject({
		rateLimit: null,
		sessionWindow: null,
		lastActivity: null,
		weeklyBudget: null,
		blockBudget: null,
	});
	expect(first[0]).toMatchObject({ weeklyBudget: 900, blockBudget: 60 });
	expect(JSON.parse(read(days)).agents["claude:default"]).toBeUndefined();
	expect(JSON.parse(read(cache)).agents).toMatchObject(legacy);
	const { setAgentBudget } = await import("@/shared/lib/agents/agent-limits-store");
	await setAgentBudget("codex:work", 400);
	expect(JSON.parse(read(budgets))).toEqual({ codex: 900, "codex#5h": 60, "custom-aider": 50, "codex:work": 400 });

	fs.appendFileSync(root + path, turn(6));
	const all = await reload();
	expect(all.map((a) => a.allTime.total)).toEqual([0, 0, 18, 0]);
	expect(all[3].weeklyBudget).toBe(400);
	fs.unlinkSync(root + path);
	fs.unlinkSync(work + "/claude/stats-cache.json");
	expect((await reload()).map((a) => a.allTime.total)).toEqual([0, 0, 18, 0]);
	const saved = read(days);
	expect(JSON.parse(saved)).toMatchObject({ note: "keep", agents: { codex: combined, claude: combined } });
	expect((await reload()).map((a) => a.allTime.total)).toEqual([0, 0, 18, 0]);
	expect(read(days)).toBe(saved);
	expect(read(days)).toBe(oldDays);
	expect(read(cache)).toBe(oldCache);
	expect(JSON.parse(read(cache)).agents).toMatchObject(legacy);
});

it("upgrades a pre-profile cache without a day file and never treats an aggregate as Default", async () => {
	put(cache, { version: 3, agents: { codex: { [home + "/.codex/sessions/old.jsonl"]: slice(17) } } });
	expect((await reload(["codex"]))[0].allTime.total).toBe(0);
	expect(fs.existsSync(data + "/" + days)).toBe(false);
	const { getAgentUsage } = await import("@/shared/lib/agents/agent-usage");
	expect((await getAgentUsage(undefined, ["codex"])).legacyOnly).toEqual([
		{ agentId: "codex", accountId: "default", days: [{ date, total: 17 }] },
	]);
	put(days, { agents: { codex: { [date]: totals(999) } } });
	put(cache, { version: 3, agents: {} });
	expect((await reload(["codex"]))[0].allTime.total).toBe(0);
	expect(JSON.parse(read(days)).agents.codex[date]).toEqual(totals(999));
});

it.each(['{"agents":', '{"version":99,"agents":{}}'])(
	"leaves unreadable or unknown history intact (%s)",
	async (raw) => {
		write(data, cache, raw);
		write(data, days, raw);
		write(data, corrected, raw);
		write(data, budgets, "{");
		write(home, ".codex/sessions/live.jsonl", turn(8));
		expect((await reload(["codex"]))[0].allTime.total).toBe(8);
		const { setAgentBudget } = await import("@/shared/lib/agents/agent-limits-store");
		await expect(setAgentBudget("codex", 10)).rejects.toThrow();
		expect(read(budgets)).toBe("{");
		expect(read(cache)).toBe(raw);
		expect(read(days)).toBe(raw);
		expect(read(corrected)).toBe(raw);
	},
);

it("imports Electron budget settings once and leaves Electron caches and day files in place", async () => {
	const backup = home + "/backup";
	write(backup, budgets, JSON.stringify({ claude: 1234, "claude#5h": 50 }));
	write(backup, cache, JSON.stringify({ version: 3, agents: {} }));
	write(backup, days, JSON.stringify({ agents: { claude: { [date]: totals(500) } } }));
	const { importElectronFiles } = await import("@/shared/lib/migration/import-files");
	await importElectronFiles(backup);
	expect((await reload(["claude"]))[0]).toMatchObject({ weeklyBudget: 1234, blockBudget: 50, allTime: { total: 0 } });
	expect(fs.existsSync(data + "/" + days)).toBe(false);
	put(budgets, { claude: 987 });
	await importElectronFiles(backup);
	expect((await reload(["claude"]))[0].weeklyBudget).toBe(987);
});

it("keeps a partially upgraded cache read-only and excludes foreign paths", async () => {
	const path = home + "/.codex/sessions/2026/10/08/deleted.jsonl";
	put(cache, {
		version: 3,
		agents: {
			codex: { [path]: slice(12) },
			"codex:default": {
				[path]: slice(18),
				[data + "/agent-accounts/other/codex/sessions/foreign.jsonl"]: slice(1000),
			},
		},
	});
	const original = read(cache);
	write(data, days, "{");
	expect((await reload(["codex"]))[0].allTime.total).toBe(0);
	const { getAgentUsage } = await import("@/shared/lib/agents/agent-usage");
	expect((await getAgentUsage(undefined, ["codex"])).legacyOnly).toEqual([
		{ agentId: "codex", accountId: "default", days: [{ date, total: 18 }] },
	]);
	expect(read(days)).toBe("{");
	expect(read(cache)).toBe(original);
	expect((await reload(["codex"]))[0].allTime.total).toBe(0);
});

it("reparses pre-cursor Codex files and resumes cumulative totals once across cold reloads", async () => {
	const path = home + "/.codex/sessions/current.jsonl";
	const event = (total_tokens: number, used_percent: number) =>
		JSON.stringify({
			timestamp,
			payload: {
				type: "token_count",
				info: { total_token_usage: { total_tokens } },
				rate_limits: {
					limit_id: "codex",
					primary: { used_percent, window_minutes: 300, resets_at: Math.floor(Date.now() / 1000) + 600 },
				},
			},
		}) + "\n";
	write(home, ".codex/sessions/current.jsonl", event(120, 10));
	const stat = fs.statSync(path);
	put(cache, {
		version: 3,
		agents: {
			"codex:default": {
				[path]: { ...slice(0), daily: {}, size: stat.size, offset: stat.size, mtimeMs: stat.mtimeMs },
			},
		},
	});
	expect((await reload(["codex"]))[0]).toMatchObject({ uncertain: true, allTime: { total: 0 } });
	fs.appendFileSync(path, event(120, 20) + event(180, 35));
	const [updated] = await reload(["codex"]);
	expect(updated.allTime.total).toBe(60);
	expect(updated.session.total).toBe(60);
	expect(updated.rateLimit?.usedPercent).toBe(35);
	expect((await reload(["codex"]))[0].allTime.total).toBe(60);
});

const corrected = "agent-usage-corrected-v4.json";
const assistant = (id: string, output_tokens: number, time = timestamp) =>
	JSON.stringify({
		type: "assistant",
		timestamp: time,
		message: { id, content: "private text 🐈", usage: { input_tokens: 10, output_tokens } },
	}) + "\n";

it("uses a lower corrected basis for both providers and leaves all old bytes unchanged across upgrades", async () => {
	const claude = home + "/.claude/projects/-shop/chat.jsonl";
	const codex = home + "/.codex/sessions/rollout.jsonl";
	write(home, ".claude/projects/-shop/chat.jsonl", assistant("a", 15) + assistant("a", 5));
	write(home, ".codex/sessions/rollout.jsonl", turn(7));
	write(
		home,
		".claude/stats-cache.json",
		JSON.stringify({ dailyModelTokens: [{ date, tokensByModel: { opus: 700 } }] }),
	);
	const agents = {
		claude: { [date]: totals(900) },
		"claude:default": { [date]: totals(600) },
		codex: { [date]: totals(800) },
		"codex:default": { [date]: totals(500) },
	};
	put(days, { agents });
	put(cache, {
		version: 3,
		agents: {
			claude: { [claude]: slice(500) },
			codex: { [codex]: slice(700) },
			"claude:default": { [claude]: slice(800) },
		},
	});
	const before = [read(cache), read(days)];
	const first = await reload();
	expect(first.map((a) => [a.allTime.total, a.session.total, a.allTime.messages])).toEqual([
		[15, 15, 1],
		[7, 7, 1],
	]);
	const { getAgentUsage } = await import("@/shared/lib/agents/agent-usage");
	expect((await getAgentUsage()).legacyOnly).toEqual([
		{ agentId: "claude", accountId: "default", days: [{ date, total: 600, overlap: true }] },
		{ agentId: "codex", accountId: "default", days: [{ date, total: 500, overlap: true }] },
		{ agentId: "claude", accountId: null, days: [{ date, total: 900, overlap: true }] },
		{ agentId: "codex", accountId: null, days: [{ date, total: 800, overlap: true }] },
	]);
	const saved = read(corrected);
	const modified = fs.statSync(data + "/" + corrected).mtimeMs;
	expect(saved).not.toContain("private text");
	expect((await reload()).map((a) => a.allTime.total)).toEqual([15, 7]);
	expect(read(corrected)).toBe(saved);
	expect(fs.statSync(data + "/" + corrected).mtimeMs).toBe(modified);
	// A stale parser cursor under the new namespace must also force a reparse.
	const oldCursor = JSON.parse(saved);
	const file = oldCursor.agents["claude:default"][claude];
	file.claudeParserVersion = 1;
	file.daily[date] = totals(999);
	file.claudeMessages = {};
	put(corrected, oldCursor);
	expect((await reload(["claude"]))[0].allTime.total).toBe(15);
	expect(JSON.parse(read(corrected)).agents["claude:default"][claude].claudeParserVersion).toBe(2);
	expect([read(cache), read(days)]).toEqual(before);
});

it("retries a partial multi-byte line and replaces an earlier message after a cold restart", async () => {
	const path = home + "/.claude/projects/-shop/chat.jsonl";
	const initial = assistant("a", 90) + assistant("b", 5);
	const bytes = Buffer.from(assistant("a", 3));
	const split = bytes.indexOf(Buffer.from("🐈")) + 2;
	write(home, ".claude/projects/-shop/chat.jsonl", Buffer.concat([Buffer.from(initial), bytes.subarray(0, split)]));
	const [first] = await reload(["claude"]);
	expect(first.allTime.total).toBe(115);
	expect(JSON.parse(read(corrected)).agents["claude:default"][path].offset).toBe(Buffer.byteLength(initial));
	fs.appendFileSync(path, bytes.subarray(split, split + 2));
	expect((await reload(["claude"]))[0].allTime.total).toBe(115);
	fs.appendFileSync(path, bytes.subarray(split + 2));
	const [second] = await reload(["claude"]);
	expect(second.allTime).toMatchObject({ total: 28, messages: 2 });
	expect(second.session).toEqual(second.allTime);
	fs.appendFileSync(path, assistant("a", 3));
	const { getAgentUsage } = await import("@/shared/lib/agents/agent-usage");
	const concurrent = await Promise.all([getAgentUsage(timestamp, ["claude"]), getAgentUsage(timestamp, ["claude"])]);
	expect(concurrent.map((r) => r.agents[0].allTime.total)).toEqual([28, 28]);
	fs.unlinkSync(path);
	const [removed] = await reload(["claude"]);
	expect(removed.allTime.total).toBe(28);
	expect(removed.session.total).toBe(0);
	expect(removed.lastActivity).toBeNull();
	expect(removed.sessionWindow).toBeNull();
});

it("deduplicates a copied message within one home and preserves the same ID in another home", async () => {
	put("agent-accounts.json", { accounts: [{ id: "work", label: "Work" }], activeId: "work" });
	write(home, ".claude/projects/-shop/chat.jsonl", assistant("a", 90, "2026-10-08T09:00:00.000Z"));
	write(home, ".claude/projects/-shop/fork.jsonl", assistant("a", 4));
	write(data, "agent-accounts/work/claude/projects/-shop/chat.jsonl", assistant("a", 8));
	for (let pass = 0; pass < 2; pass++) {
		const agents = await reload(["claude"]);
		expect(agents.map((a) => [a.accountId, a.allTime.total, a.session.total])).toEqual([
			[undefined, 14, 14],
			["work", 18, 18],
		]);
	}
});

it("does not mistake a numeric fragment on a second partial scan for a complete event", async () => {
	const line = assistant("stream", 12345);
	const split = line.indexOf("12345");
	const path = home + "/.claude/projects/-shop/stream.jsonl";
	write(home, ".claude/projects/-shop/stream.jsonl", line.slice(0, split));
	expect((await reload(["claude"]))[0].allTime.total).toBe(0);
	fs.appendFileSync(path, line.slice(split, split + 3));
	expect((await reload(["claude"]))[0].allTime.total).toBe(0);
	fs.appendFileSync(path, line.slice(split + 3));
	expect((await reload(["claude"]))[0].allTime.total).toBe(12355);
});

it("counts 31,588 synthetic usage lines as 13,864 final messages across chunk boundaries", async () => {
	const count = 13864;
	const stream = Array.from({ length: 31588 }, (_, index) =>
		assistant("msg_" + (index % count), Math.floor(index / count) + 1),
	);
	write(home, ".claude/projects/-large/rollout.jsonl", stream.join(""));
	const expected = count * 12 + (31588 - 2 * count);
	for (let pass = 0; pass < 2; pass++) {
		const [agent] = await reload(["claude"]);
		expect(agent.allTime).toMatchObject({ messages: count, total: expected });
		expect(agent.session).toEqual(agent.allTime);
	}
});

it("moves a streamed message across a session and day boundary without leaving the previous day in the ledger", async () => {
	const path = home + "/.claude/projects/test/midnight.jsonl";
	write(home, ".claude/projects/test/midnight.jsonl", assistant("moving", 30, "2026-10-07T23:59:59.000Z"));
	const [first] = await reload(["claude"]);
	expect(first.session.total).toBe(0);
	expect(first.allTime.total).toBe(40);
	fs.appendFileSync(path, assistant("moving", 2, timestamp));
	const [last] = await reload(["claude"]);
	expect(last.session).toMatchObject({ total: 12, messages: 1 });
	expect(last.allTime).toEqual(last.session);
	expect(Object.keys(JSON.parse(read(corrected)).agents["claude:default"][path].daily)).toEqual([date]);
});

it("keeps removed Claude IDs through shrink, empty rewrite, return and concurrent refresh without freezing corrections", async () => {
	const path = home + "/.claude/projects/rewrite/chat.jsonl";
	write(home, ".claude/projects/rewrite/chat.jsonl", assistant("gone", 40) + assistant("kept", 90));
	expect((await reload(["claude"]))[0].allTime.total).toBe(150);
	fs.writeFileSync(path, assistant("kept", 2));
	const { getAgentUsage } = await import("@/shared/lib/agents/agent-usage");
	const reports = await Promise.all(Array.from({ length: 4 }, () => getAgentUsage(timestamp, ["claude"])));
	for (const {
		agents: [agent],
	} of reports) {
		expect(agent.allTime).toMatchObject({ total: 62, messages: 2, input: 20, output: 42 });
		expect(agent.session).toMatchObject({ total: 12, messages: 1 });
	}
	const saved = read(corrected);
	expect((await reload(["claude"]))[0].allTime.total).toBe(62);
	expect(read(corrected)).toBe(saved);
	fs.writeFileSync(path, "");
	const [empty] = await reload(["claude"]);
	expect(empty.allTime.total).toBe(62);
	expect(empty.session.total).toBe(0);
	expect(empty.lastActivity).toBeNull();
	fs.appendFileSync(path, assistant("gone", 1));
	const [back] = await reload(["claude"]);
	expect(back.allTime.total).toBe(23);
	expect(back.session.total).toBe(11);
	fs.unlinkSync(path);
	expect((await reload(["claude"]))[0].allTime.total).toBe(23);
});

it("deduplicates archived IDs against copies and isolates matching IDs in another profile", async () => {
	put("agent-accounts.json", { accounts: [{ id: "work", label: "Work" }], activeId: "work" });
	const root = home + "/.claude/projects/shop";
	write(root, "a.jsonl", assistant("moved", 90) + assistant("removed", 99));
	write(root, "b.jsonl", assistant("removed", 19));
	fs.utimesSync(root + "/a.jsonl", 100, 100);
	fs.utimesSync(root + "/b.jsonl", 200, 200);
	write(data, "agent-accounts/work/claude/projects/shop/c.jsonl", assistant("removed", 3));
	expect((await reload(["claude"])).map((a) => a.allTime.total)).toEqual([129, 13]);
	fs.writeFileSync(root + "/a.jsonl", "");
	fs.writeFileSync(root + "/b.jsonl", "");
	write(root, "copy.jsonl", assistant("moved", 1));
	for (let i = 0; i < 2; i++) {
		const [main, work] = await reload(["claude"]);
		expect(main.allTime).toMatchObject({ total: 40, messages: 2 });
		expect(main.session.total).toBe(11);
		expect(work.allTime.total).toBe(13);
	}
	fs.unlinkSync(root + "/copy.jsonl");
	expect((await reload(["claude"]))[0].allTime.total).toBe(40);
});

it("keeps full overlapping legacy context unassigned through reload without deriving a remainder", async () => {
	const values = { claude: { [date]: totals(900) }, "claude:work": { [date]: totals(700) } };
	put(days, { agents: values });
	put("agent-accounts.json", { accounts: [{ id: "work", label: "Work" }], activeId: "work" });
	write(data, "agent-accounts/work/claude/projects/shop/chat.jsonl", assistant("one", 5));
	const original = read(days);
	for (let pass = 0; pass < 2; pass++) {
		const agents = await reload(["claude"]);
		expect(agents.map((a) => a.allTime.total)).toEqual([0, 15]);
		const { getAgentUsage } = await import("@/shared/lib/agents/agent-usage");
		expect((await getAgentUsage(timestamp, ["claude"])).legacyOnly).toEqual([
			{ agentId: "claude", accountId: "work", days: [{ date, total: 700, overlap: true }] },
			{ agentId: "claude", accountId: null, days: [{ date, total: 900, overlap: true }] },
		]);
		expect(read(days)).toBe(original);
	}
});

it("distinguishes a longer replacement and a same-size rewrite from a real append", async () => {
	const path = home + "/.claude/projects/test/chat.jsonl";
	write(home, ".claude/projects/test/chat.jsonl", assistant("a", 9) + assistant("b", 2));
	await reload(["claude"]);
	fs.writeFileSync(path, assistant("b", 1) + assistant("c", 4) + assistant("d", 5));
	const [grown] = await reload(["claude"]);
	expect(grown.allTime.total).toBe(19 + 11 + 14 + 15);
	expect(grown.session.total).toBe(11 + 14 + 15);
	fs.writeFileSync(path, assistant("b", 1) + assistant("c", 2) + assistant("d", 5));
	fs.utimesSync(path, Date.now() / 1000, Date.now() / 1000 + 10);
	const [sameSize] = await reload(["claude"]);
	expect(sameSize.allTime.total).toBe(19 + 11 + 12 + 15);
	fs.appendFileSync(path, assistant("a", 1));
	const [returned] = await reload(["claude"]);
	expect(returned.allTime.total).toBe(11 + 11 + 12 + 15);
	expect(returned.session).toEqual(returned.allTime);
});

it("preserves disjoint Codex days but never stacks surviving days or cumulative balances", async () => {
	const path = home + "/.codex/sessions/rewrite.jsonl";
	const previous = turn(30).replace(date, "2026-10-07");
	write(home, ".codex/sessions/rewrite.jsonl", previous + turn(60));
	expect((await reload(["codex"]))[0].allTime.total).toBe(90);
	fs.writeFileSync(path, turn(15));
	const [shrunk] = await reload(["codex"]);
	expect(shrunk.allTime.total).toBe(45);
	expect(shrunk.session.total).toBe(15);
	expect((await reload(["codex"]))[0].allTime.total).toBe(45);
	fs.writeFileSync(
		path,
		JSON.stringify({ timestamp, payload: { type: "token_count", info: { total_token_usage: { total_tokens: 45 } } } }) +
			"\n",
	);
	expect((await reload(["codex"]))[0].allTime.total).toBe(45);
	fs.writeFileSync(path, "");
	expect((await reload(["codex"]))[0].allTime.total).toBe(45);
});
