import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatItem } from "@/shared/lib/agents/chat/contract";

import {
	inputOf,
	listed,
	load,
	open,
	PASTE,
	PROJECT,
	print,
	register,
	resetWorld,
	rollout,
	SCREEN,
	settled,
	startClaude,
	tick,
	userMessage,
	world,
} from "./world";

beforeEach(resetWorld);
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

async function ready() {
	const app = await load();
	const run = await startClaude(app);
	const port = await open(app, run.id);
	return { app, port, ...run };
}

const marker = (id: string, turnId: string, kind: "error" | "interrupted", parentId?: string): ChatItem => ({
	id,
	turnId,
	parentId,
	kind: "marker",
	marker: kind,
});
const reply = (id: string, turnId: string): ChatItem => ({
	id,
	turnId,
	kind: "message",
	role: "assistant",
	text: "Done",
});
const history = (sessionId: string, items: ChatItem[], ended = true) =>
	world.transcripts.set(sessionId, { items, ended });

async function queueTwoAndSendFirst() {
	const run = await ready();
	register(run.runId, run.sessionId, "busy");
	await settled(run.port.send("first"));
	await settled(run.port.send("second"));
	register(run.runId, run.sessionId, "idle");
	await tick(3_000);
	expect(inputOf(run.runId)).toEqual([PASTE("first"), "\r"]);
	return run;
}

describe("a turn that ends with an error", () => {
	it("pauses the queue until the user resumes it", async () => {
		const { port, runId, sessionId } = await queueTwoAndSendFirst();
		history(sessionId, [userMessage("u1", "first"), marker("e1", "u1", "error")]);
		await tick(5_000);

		expect(inputOf(runId)).toEqual([PASTE("first"), "\r"]);
		expect(port.snapshot()).toMatchObject({ queuePaused: true, queue: [{ text: "second" }] });

		port.resumeQueue();
		await tick(3_000);
		expect(inputOf(runId)).toEqual([PASTE("first"), "\r", PASTE("second"), "\r"]);
	});

	it("pauses it too when the message was typed in the terminal", async () => {
		const { port, runId, sessionId } = await ready();
		register(runId, sessionId, "busy");
		history(sessionId, [userMessage("u1", "typed there")], false);
		await settled(port.send("next"));

		history(sessionId, [userMessage("u1", "typed there"), marker("e1", "u1", "error")]);
		register(runId, sessionId, "idle");
		await tick(5_000);

		expect(inputOf(runId)).toEqual([]);
		expect(port.snapshot().queuePaused).toBe(true);
	});

	it("still lets a new message through", async () => {
		const { port, runId, sessionId } = await ready();
		history(sessionId, [userMessage("u1", "earlier"), marker("e1", "u1", "error")]);
		await tick(2_000);

		expect(await settled(port.send("try again"))).toBe("sending");
		expect(inputOf(runId)).toEqual([PASTE("try again"), "\r"]);
	});

	it.each([
		["the agent carried on", [marker("e1", "u1", "error"), reply("a1", "u1")]],
		["only a subagent failed", [reply("a1", "u1"), marker("e1", "u1", "error", "call")]],
	])("keeps sending when %s", async (_case, rest) => {
		const { runId, sessionId } = await queueTwoAndSendFirst();
		history(sessionId, [userMessage("u1", "first"), ...rest]);
		await tick(5_000);

		expect(inputOf(runId)).toEqual([PASTE("first"), "\r", PASTE("second"), "\r"]);
	});
});

describe("a turn stopped by the user", () => {
	it("pauses the queue when it was stopped in the terminal", async () => {
		const { port, runId, sessionId } = await queueTwoAndSendFirst();
		history(sessionId, [userMessage("u1", "first"), marker("i1", "u1", "interrupted")]);
		await tick(5_000);

		expect(inputOf(runId)).toEqual([PASTE("first"), "\r"]);
		expect(port.snapshot().queuePaused).toBe(true);
	});

	it("sends what was written after Stop, although the transcript records the stop later", async () => {
		const { port, runId, sessionId } = await ready();
		register(runId, sessionId, "busy");
		history(sessionId, [userMessage("u1", "go")], false);
		await tick(2_000);
		await settled(port.stop());
		await settled(port.send("do this instead"));

		history(sessionId, [userMessage("u1", "go"), marker("i1", "u1", "interrupted")]);
		register(runId, sessionId, "idle");
		await tick(5_000);

		expect(inputOf(runId)).toEqual(["\x1b", PASTE("do this instead"), "\r"]);
	});
});

describe("a sent message never disappears", () => {
	const shown = (port: Awaited<ReturnType<typeof ready>>["port"]) =>
		port
			.snapshot()
			.items.filter((item) => item.kind === "message")
			.map((item) => [item.text, item.delivery]);

	it("when the agent exits before recording it", async () => {
		const { port, runId } = await ready();
		await settled(port.send("hello"));
		world.terminal.exit(runId.slice(4), { code: 1, killed: false });
		await tick(2_000);

		expect(shown(port)).toEqual([["hello", "unknown"]]);
	});

	it("when it is stopped before the agent records it, and it shows once afterwards", async () => {
		const { port, sessionId } = await ready();
		await settled(port.send("hello"));
		await settled(port.stop());
		expect(shown(port)).toEqual([["hello", "unknown"]]);

		history(sessionId, [userMessage("u1", "hello"), marker("i1", "u1", "interrupted")]);
		await tick(2_000);
		expect(shown(port)).toEqual([["hello", "accepted"]]);
	});

	it("and shows once when the transcript has it after the wait ran out", async () => {
		const { port, sessionId } = await ready();
		await settled(port.send("hello"));
		await tick(25_000);
		expect(shown(port)).toEqual([["hello", "unknown"]]);

		history(sessionId, [userMessage("u1", "hello")]);
		await tick(2_000);
		expect(shown(port)).toEqual([["hello", "accepted"]]);
	});

	it("and isn't left sending when it moved the terminal to another conversation", async () => {
		const { port, runId } = await ready();
		await settled(port.send("/clear"));
		register(runId, "after-clear");
		await tick(2_000);

		expect(shown(port)).toEqual([["/clear", "unknown"]]);
	});

	it.each([
		["longer than the transcript keeps", "x".repeat(70_000), "x".repeat(64 * 1024), true],
		["with characters the terminal can't take", "red \x1b[31mtext", "red [31mtext", undefined],
	])("and is recognised when it is %s", async (_case, text, recorded, truncated) => {
		const { port, sessionId } = await ready();
		await settled(port.send(text));
		history(sessionId, [{ ...userMessage("u1", recorded), truncated }]);
		await tick(25_000);

		expect(shown(port)).toEqual([[recorded, "accepted"]]);
		expect(port.snapshot().queuePaused).toBe(false);
	});
});

describe("when saving fails", () => {
	const breakWrites = () => {
		world.storage.execute = async () => {
			throw new Error("database is locked");
		};
	};

	it("sends once and says so", async () => {
		const { port, runId } = await ready();
		breakWrites();

		expect(await settled(port.send("hello"))).toBe("sending");
		await tick(3_000);
		expect(inputOf(runId)).toEqual([PASTE("hello"), "\r"]);
	});

	it("still stops the agent", async () => {
		const { port, runId, sessionId } = await ready();
		register(runId, sessionId, "busy");
		await tick(2_000);
		breakWrites();

		await settled(port.stop());
		expect(inputOf(runId)).toEqual(["\x1b"]);
	});

	it("opens the conversation again once the queue can be read", async () => {
		const app = await load();
		const run = await startClaude(app);
		const [conversation] = await listed(app);
		const query = world.storage.query;
		world.storage.query = async (sql: string, params?: unknown[]) => {
			if (sql.includes("agent_conversation_drafts")) throw new Error("database is locked");
			return query(sql, params) as never;
		};
		const port = app.chatHost.openConversation(conversation);
		await tick(2_000);
		world.storage.query = query;
		await tick(2_000);

		expect(port.snapshot().capabilities.send).toBe(true);
		expect(await settled(port.send("hello"))).toBe("sending");
		expect(inputOf(run.runId)).toEqual([PASTE("hello"), "\r"]);
	});
});

it("doesn't call a sent message rejected when the terminal list fails afterwards", async () => {
	const { port, runId } = await ready();
	const { write, list } = world.terminal.api;
	world.terminal.api.write = async (id, data) => {
		await write(id, data);
		if (data === "\r")
			world.terminal.api.list = async () => {
				throw new Error("connection lost");
			};
	};

	expect(await settled(port.send("hello"))).toBe("sending");
	expect(inputOf(runId)).toEqual([PASTE("hello"), "\r"]);
	world.terminal.api.list = list;
});

it("starts one agent and opens it even when past conversations can't be listed", async () => {
	const app = await load();
	world.history = null as never;

	const conversation = await settled(
		app.chatHost.startConversation({ projectPath: PROJECT, agentId: "claude", firstMessage: "build it" }),
	);

	expect(conversation.runId).toBe("pty-t1");
	expect(world.terminal.sessions.size).toBe(1);
});

describe("a new Codex conversation whose file just appeared", () => {
	async function start(screen: string) {
		const app = await load();
		const conversation = await settled(
			app.chatHost.startConversation({ projectPath: PROJECT, agentId: "codex", firstMessage: "build it" }),
		);
		const runId = conversation.runId!;
		const port = app.chatHost.openConversation(conversation);
		print(runId, screen);
		await tick(3_000);
		return { app, runId, port };
	}

	it("keeps a waiting message once, however many readers notice it together", async () => {
		const { app, runId, port } = await start(SCREEN.typed);
		const { transaction } = world.storage;
		world.storage.transaction = async (work) => {
			const moved = await transaction(work);
			await new Promise((resolve) => setTimeout(resolve, 200));
			return moved;
		};

		rollout("made");
		history("made", [userMessage("u1", "typed there")]);
		const readers = [listed(app), open(app, "codex:default:made"), listed(app)];
		await tick(3_000);
		await Promise.all(readers);

		expect(port.snapshot().queue.map((message) => message.text)).toEqual(["build it"]);
		expect(inputOf(runId)).toEqual([]);
	});

	it("can be stopped at once", async () => {
		const { runId, port } = await start(SCREEN.idle);
		print(runId, SCREEN.working);
		await tick(1_000);
		rollout("made");
		history("made", [userMessage("u1", "build it")], false);

		await settled(port.stop());
		expect(inputOf(runId).at(-1)).toBe("\x1b");
	});
});

it("keeps saying why a session failed after its row was marked as seen", async () => {
	const { app, port, runId, sessionId } = await ready();
	world.history = [{ agentId: "claude", accountId: "default", sessionId, title: "x", updatedAt: 1 }];
	await tick(6_000);
	world.terminal.exit(runId.slice(4), { code: 1, killed: false });
	await tick(2_000);
	const [row] = await listed(app);
	expect(row.status).toBe("failed");

	const reopened = app.chatHost.openConversation(row);
	await app.chatHost.markSeen(row.key!);
	await tick(3_000);

	for (const each of [port, reopened])
		expect(each.snapshot()).toMatchObject({ state: "failed", problem: "The agent exited with code 1." });
	expect((await listed(app))[0].status).toBe("idle");
});
