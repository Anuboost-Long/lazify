import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { workerInstruction } from "@/features/agents/lib/swarm/swarm-plan";
import { conversationId } from "@/shared/lib/agents/chat/contract";

import {
	inputOf,
	listed,
	load,
	open,
	PASTE,
	PROJECT,
	print,
	resetWorld,
	rollout,
	SCREEN,
	settled,
	startClaude,
	tick,
	world,
} from "./world";

beforeEach(resetWorld);
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const past = (sessionId: string, updatedAt: number, title = `about ${sessionId}`) => ({
	agentId: "claude",
	accountId: "default",
	sessionId,
	title,
	updatedAt,
});

const codexHistory = (sessionId: string, title: string) => ({
	...past(sessionId, Date.now(), title),
	agentId: "codex",
});
const codexKey = (sessionId: string) => ({ agentId: "codex", accountId: "default", sessionId });

async function startCodex() {
	const app = await load();
	const { runId } = await app.agents.openAgentTerminal("codex", PROJECT);
	print(runId, SCREEN.idle);
	return { app, runId };
}

describe("a Codex session that could be more than one file", () => {
	it("shows the titled choice instead of guessing, and drops it once another file appears", async () => {
		const { app, runId } = await startCodex();
		rollout("one");
		rollout("two", Date.now() - 1_000);
		world.history = [codexHistory("one", "first prompt one"), codexHistory("two", "first prompt two")];

		const [row] = await listed(app);
		expect(row).toMatchObject({ id: `run:${runId}`, key: null });
		expect(row.candidates).toMatchObject([
			{ sessionId: "one", title: "first prompt one" },
			{ sessionId: "two", title: "first prompt two" },
		]);
		const port = await open(app, row.id);
		await expect(settled(port.send("hello"))).rejects.toThrow("certain");
		expect(inputOf(runId)).toEqual([]);

		await app.chatHost.saveDraft(row.id, "half written");
		await app.chatHost.pickTranscript(runId, codexKey("two"));
		const [picked] = await listed(app);
		expect(picked).toMatchObject({ id: conversationId(codexKey("two")), previousId: `run:${runId}` });
		expect(await app.chatHost.readDraft(picked.id)).toBe("half written");

		await tick(2_000);
		rollout("three");
		const [again] = await listed(app);
		expect(again).toMatchObject({ id: `run:${runId}`, key: null });

		await app.chatHost.saveDraft(again.id, "second thought");
		await app.chatHost.pickTranscript(runId, codexKey("one"));
		expect((await listed(app))[0].id).toBe(conversationId(codexKey("one")));
		expect(await app.chatHost.readDraft(conversationId(codexKey("one")))).toBe("second thought");
	});

	it("checks a stored pick again after a reload and forgets it when the run is gone", async () => {
		const { app, runId } = await startCodex();
		rollout("one");
		rollout("two", Date.now() - 1_000);
		await listed(app);
		await app.chatHost.pickTranscript(runId, codexKey("one"));
		vi.clearAllTimers();
		world.terminal.reloadPage();
		vi.resetModules();

		const reloaded = await load();
		expect((await listed(reloaded))[0].id).toBe(conversationId(codexKey("one")));

		world.terminal.exit(runId.slice(4), { code: 0, killed: false });
		await tick();
		expect(world.storage.db.prepare("SELECT * FROM agent_run_transcripts").all()).toEqual([]);
	});

	it("won't let two runs claim one new file", async () => {
		const { app } = await startCodex();
		await app.agents.openAgentTerminal("codex", PROJECT);
		rollout("only");

		expect((await listed(app)).filter((row) => row.runId).map((row) => row.key)).toEqual([null, null]);
	});

	it("sends the first message of a new chat, then follows it to its file", async () => {
		const app = await load();
		const conversation = await settled(
			app.chatHost.startConversation({ projectPath: PROJECT, agentId: "codex", firstMessage: "build it" }),
		);
		const runId = conversation.runId!;
		await app.chatHost.saveDraft(conversation.id, "next thought");
		print(runId, SCREEN.idle);
		await tick(3_000);
		expect(inputOf(runId)).toEqual([PASTE("build it"), "\r"]);

		rollout("made");
		const [row] = await listed(app);
		expect(row).toMatchObject({ id: conversationId(codexKey("made")), previousId: conversation.id });
		expect(await app.chatHost.readDraft(row.id)).toBe("next thought");
	});
});

describe("listing", () => {
	it("puts every running conversation on the first page and pages through the rest once", async () => {
		const app = await load();
		const runs = [];
		for (let index = 0; index < 32; index++) runs.push(await startClaude(app));
		world.history = Array.from({ length: 40 }, (_, index) => past(`old-${index}`, Date.now() + index));

		const first = await app.chatHost.listConversations({ projectPath: PROJECT });
		expect(first.conversations.map((row) => row.runId)).toEqual(expect.arrayContaining(runs.map((run) => run.runId)));
		expect(first.conversations).toHaveLength(32);

		const second = await app.chatHost.listConversations({ projectPath: PROJECT, cursor: first.nextCursor });
		const third = await app.chatHost.listConversations({ projectPath: PROJECT, cursor: second.nextCursor });
		const older = [...second.conversations, ...third.conversations].map((row) => row.id);
		expect(new Set(older).size).toBe(40);
		expect(older).toHaveLength(40);
		expect(third.nextCursor).toBeUndefined();
	});

	it("prefers the saved title, then the panel's, then the first prompt, and searches every page", async () => {
		const app = await load();
		const run = await startClaude(app);
		world.history = [
			past(run.sessionId, Date.now(), "first prompt"),
			...Array.from({ length: 40 }, (_, index) => past(`old-${index}`, 1_000 + index)),
		];
		const titles = async () => (await listed(app)).find((row) => row.id === run.id)!.title;

		expect((await listed(app)).filter((row) => row.id === run.id)).toHaveLength(1);
		expect(await titles()).toBe("first prompt");
		world.layout = JSON.stringify({ refs: { [run.runId]: { runId: run.runId, title: "Panel name" } } });
		expect(await titles()).toBe("Panel name");
		await app.chatHost.renameConversation((await listed(app))[0].key!, "Saved name");
		expect(await titles()).toBe("Saved name");

		const found = await app.chatHost.listConversations({ projectPath: PROJECT, search: "OLD-0" });
		expect(found.conversations.map((row) => row.id)).toEqual(["claude:default:old-0"]);
	});

	it("names a past swarm worker by its job and swarm, and finds it by either", async () => {
		const app = await load();
		const prompt = workerInstruction("Home widgets", "Tidy Home", { name: "Glow fix", scope: "src/features/home" });
		world.history = [past("worker", 2_000, `${prompt.slice(0, 159)}…`), past("own", 1_000, "You are the best")];

		expect(await listed(app)).toMatchObject([
			{ title: "Glow fix", workerOf: "Home widgets" },
			{ title: "You are the best", workerOf: undefined },
		]);
		for (const search of ["glow", "home widgets"]) {
			const found = await app.chatHost.listConversations({ projectPath: PROJECT, search });
			expect(found.conversations.map((row) => row.key?.sessionId)).toEqual(["worker"]);
		}
	});

	it("archives, and marks unread what changed since it was seen", async () => {
		const app = await load();
		world.history = [past("a", 1_000)];
		const key = (await listed(app))[0].key!;

		await app.chatHost.markSeen(key);
		world.history = [past("a", Date.now() + 60_000)];
		await tick(6_000);
		expect((await listed(app))[0].status).toBe("unread");

		await app.chatHost.setArchived(key, true);
		expect(await listed(app)).toEqual([]);
		const archived = await app.chatHost.listConversations({ projectPath: PROJECT, archived: true });
		expect(archived.conversations).toHaveLength(1);
	});

	it("announces a change only when the list or a status changes", async () => {
		const app = await load();
		const run = await startClaude(app);
		const changed = vi.fn();
		const stop = app.chatHost.onConversationsChanged(changed);
		await tick(3_000);
		expect(changed).not.toHaveBeenCalled();

		for (let index = 0; index < 20; index++) print(run.runId, "more output\r\n");
		await tick(3_000);
		expect(changed).not.toHaveBeenCalled();

		print(run.runId, SCREEN.menu);
		await tick(3_000);
		expect(changed).toHaveBeenCalledTimes(1);
		expect((await listed(app))[0].status).toBe("needs-you");
		stop();
	});

	it("forgets an earlier failure once the conversation is resumed", async () => {
		const app = await load();
		const run = await startClaude(app);
		world.history = [past(run.sessionId, 1_000)];
		await listed(app);
		world.terminal.exit(run.runId.slice(4), { code: 1, killed: false });
		await tick();
		const [failed] = await listed(app);
		expect(failed.status).toBe("failed");

		const resumed = await app.chatHost.resumeConversation(failed);
		world.terminal.exit(resumed.runId!.slice(4), { code: 0, killed: false });
		await tick();

		expect((await listed(app))[0].status).toBe("idle");
	});

	it("resumes under the owning account, once", async () => {
		const app = await load();
		world.files["/app/agent-accounts.json"] = JSON.stringify({ accounts: [{ id: "amn", label: "AMN" }] });
		world.history = [{ ...past("kept", 1_000), accountId: "amn" }];
		const [row] = await listed(app);

		const [first, second] = await Promise.all([
			app.chatHost.resumeConversation(row),
			app.chatHost.resumeConversation(row),
		]);
		const third = await app.chatHost.resumeConversation(row);

		expect(new Set([first.runId, second.runId, third.runId]).size).toBe(1);
		expect(world.terminal.sessions.size).toBe(1);
		expect([...world.terminal.sessions.values()][0].metadata).toMatchObject({ accountId: "amn", sessionId: "kept" });
	});
});
