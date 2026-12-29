import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	inputOf,
	load,
	open,
	PASTE,
	PROJECT,
	print,
	register,
	resetWorld,
	rollout,
	SCREEN,
	sessionOf,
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

describe("sending", () => {
	it("pastes, presses Return, and marks the message accepted once the transcript has it", async () => {
		const { port, runId, sessionId } = await ready();

		expect(await settled(port.send("run the tests"))).toBe("sending");
		expect(inputOf(runId)).toEqual([PASTE("run the tests"), "\r"]);
		expect(port.snapshot().items.at(-1)).toMatchObject({ text: "run the tests", delivery: "sending" });

		world.transcripts.set(sessionId, { items: [userMessage("u1", "run the tests")], ended: true });
		await tick(2_000);

		expect(port.snapshot().items).toEqual([{ ...userMessage("u1", "run the tests"), delivery: "accepted" }]);
	});

	it.each([
		["@src/app.ts", "@src/app.ts "],
		["a trailing slash \\", "a trailing slash \\ "],
	])("keeps Return working after %j", async (text, pasted) => {
		const { port, runId } = await ready();

		await settled(port.send(text));

		expect(inputOf(runId)).toEqual([PASTE(pasted), "\r"]);
	});

	it("reports a message as unknown and pauses when the transcript never shows it", async () => {
		const { port } = await ready();
		await settled(port.send("hello"));

		await tick(21_000);

		expect(port.snapshot().items.at(-1)).toMatchObject({ text: "hello", delivery: "unknown" });
		expect(port.snapshot().queuePaused).toBe(true);
		await settled(port.send("again"));
		expect(port.snapshot().queuePaused).toBe(false);
	});
});

describe("a permission menu is never answered", () => {
	it("holds the message while the terminal waits", async () => {
		const { port, runId } = await ready();
		print(runId, SCREEN.menu);

		expect(await settled(port.send("1"))).toBe("queued");

		expect(inputOf(runId)).toEqual([]);
		expect(port.snapshot()).toMatchObject({ state: "waiting", hold: "terminal-prompt", queuePaused: true });
		expect(port.snapshot().items.at(-1)).toMatchObject({ kind: "request", request: { kind: "terminal" } });
	});

	it("withholds Return when the menu appears after the paste", async () => {
		const { port, runId } = await ready();
		const write = world.terminal.api.write;
		world.terminal.api.write = async (id, data) => {
			await write(id, data);
			if (data.startsWith("\x1b[200~")) print(runId, SCREEN.menu);
		};

		expect(await settled(port.send("yes"))).toBe("rejected");

		expect(inputOf(runId)).toEqual([PASTE("yes")]);
		expect(port.snapshot()).toMatchObject({ queuePaused: true, queue: [{ text: "yes" }] });
		await tick(5_000);
		expect(inputOf(runId)).toEqual([PASTE("yes")]);
	});

	it("holds it when a menu is on screen that the attention flag no longer covers", async () => {
		const { app, port, runId } = await ready();
		print(runId, SCREEN.menu);
		app.scripts.ptyWrite(runId, "\r");

		await settled(port.send("yes"), 5_000);

		expect(inputOf(runId)).toEqual(["\r"]);
		expect(port.snapshot().hold).toBe("terminal-prompt");
	});

	it("refuses to answer requests itself", async () => {
		const { port } = await ready();

		await expect(port.respond("x", { kind: "plan", approved: true })).rejects.toThrow();
	});
});

const composers = {
	boxed: (lines: string[]) => [
		"╭────────╮",
		...lines.map((line, index) => `│ ${index ? " " : ">"} ${line} │`),
		"╰────────╯",
		"  ? for shortcuts",
	],
	unboxed: (lines: string[]) => [
		"────────",
		...lines.map((line, index) => `${index ? " " : "❯"} ${line}`),
		"────────",
		"  ? for shortcuts",
	],
};

function echoInto(runId: string, draw: (lines: string[]) => string[]) {
	const write = world.terminal.api.write;
	world.terminal.api.write = async (id, data) => {
		await write(id, data);
		if (!data.startsWith("\x1b[200~")) return;
		const lines = data.slice(6, -6).split("\r");
		print(runId, `\x1b[2J\x1b[H${draw(lines).join("\r\n")}`);
	};
}

describe("the turn Claude records about itself", () => {
	it("holds a message while Claude is busy, whatever the screen suggests, then sends without a quiet spell", async () => {
		const { port, runId, sessionId } = await ready();
		register(runId, sessionId, "busy");

		expect(await settled(port.send("next"))).toBe("queued");
		await tick(5_000);
		expect(inputOf(runId)).toEqual([]);
		expect(port.snapshot().state).toBe("working");

		register(runId, sessionId, "idle");
		await tick(2_000);
		expect(inputOf(runId)).toEqual([PASTE("next"), "\r"]);
	});

	it("shows idle as soon as Claude is, while the screen still reads as working", async () => {
		const { port, runId, sessionId } = await ready();
		print(runId, SCREEN.working);
		await tick();
		expect(port.snapshot().state).toBe("working");

		register(runId, sessionId, "idle");
		await tick(1_100);
		expect(port.snapshot().state).toBe("idle");
	});

	it("sends again after a menu is dismissed with Escape, but not while one is still on screen", async () => {
		const { port, runId, sessionId } = await ready();
		print(runId, SCREEN.menu);
		register(runId, sessionId, "idle");
		expect(await settled(port.send("next"))).toBe("queued");
		await tick(3_000);
		expect(inputOf(runId)).toEqual([]);

		print(runId, SCREEN.idle);
		port.resumeQueue();
		await tick(2_000);
		expect(inputOf(runId)).toEqual([PASTE("next"), "\r"]);
	});

	it("shows a Codex session as idle once its file says the turn ended", async () => {
		const app = await load();
		const { runId } = await app.agents.openAgentTerminal("codex", PROJECT);
		rollout("s1");
		world.transcripts.set("s1", { items: [], ended: false });
		print(runId, SCREEN.working);
		const port = await open(app, "codex:default:s1");
		expect(port.snapshot().state).toBe("working");

		world.transcripts.set("s1", { items: [], ended: true });
		await tick(1_100);
		expect(port.snapshot().state).toBe("idle");
	});

	it("types nothing while Claude waits for an answer", async () => {
		const { port, runId, sessionId } = await ready();
		register(runId, sessionId, "waiting");

		expect(await settled(port.send("next"))).toBe("queued");
		await settled(port.stop());
		await tick(5_000);
		expect(inputOf(runId)).toEqual([]);
		expect(port.snapshot()).toMatchObject({ state: "waiting", hold: "terminal-prompt" });
	});
});

describe("the echo of the pasted message", () => {
	it.each(
		["1. Fix this\n2. Then that", "Do you want to keep X?", "press enter to test", "say (y/n)\n\n> quoted"].flatMap(
			(text) => Object.entries(composers).map(([name, draw]) => [text, name, draw] as const),
		),
	)("doesn't hold back Return for %j in a %s composer", async (text, _name, draw) => {
		const { port, runId } = await ready();
		echoInto(runId, draw);

		expect(await settled(port.send(text))).toBe("sending");

		expect(inputOf(runId)).toEqual([PASTE(text.replaceAll("\n", "\r")), "\r"]);
	});

	it("still holds back Return when a second choice sits under the echoed text", async () => {
		const { port, runId } = await ready();
		echoInto(runId, () => ["Do you want to proceed?", "❯ 1. Yes", "  2. No"]);

		await settled(port.send("1. Yes"));

		expect(inputOf(runId)).toEqual([PASTE("1. Yes")]);
	});
});

describe("old text above an empty composer", () => {
	it.each(["> 1. an earlier list", "You can press enter to continue."])("doesn't hold sends: %j", async (old) => {
		const { port, runId } = await ready();
		print(runId, SCREEN.idle.replace("╭", `${old}\r\n\r\n╭`));

		await settled(port.send("next"));

		expect(inputOf(runId)).toEqual([PASTE("next"), "\r"]);
	});
});

describe("a message never joins typed text", () => {
	it("waits for a draft to be cleared, then sends", async () => {
		const { app, port, runId } = await ready();
		app.scripts.ptyWrite(runId, "ab");

		expect(await settled(port.send("hello"), 5_000)).toBe("queued");
		expect(inputOf(runId)).toEqual(["ab"]);
		expect(port.snapshot().hold).toBe("terminal-draft");

		app.scripts.ptyWrite(runId, "\x15");
		await tick(4_000);
		expect(inputOf(runId)).toEqual(["ab", "\x15", PASTE("hello"), "\r"]);
	});

	it.each([
		["plain", "half a thought"],
		["explicitly white", "\x1b[38;2;255;255;255mhalf a thought\x1b[0m"],
	])("sees a %s draft on screen that was typed before a reload", async (_style, draft) => {
		const { port, runId } = await ready();
		print(runId, SCREEN.typed.replace("half a thought", draft));

		await settled(port.send("hello"), 5_000);

		expect(inputOf(runId)).toEqual([]);
		expect(port.snapshot().hold).toBe("terminal-draft");
	});
});

describe("a message only goes to the conversation shown", () => {
	it("rejects once the terminal has moved to another conversation", async () => {
		const { port, runId } = await ready();
		register(runId, "after-clear");

		await expect(settled(port.send("hello"))).rejects.toThrow();
		await tick(2_000);

		expect(inputOf(runId)).toEqual([]);
		expect(port.snapshot()).toMatchObject({ state: "history-only", hold: "not-running" });
		expect(port.snapshot().capabilities.send).toBe(false);
	});

	it("withholds Return when the conversation changes after the paste", async () => {
		const { port, runId } = await ready();
		const write = world.terminal.api.write;
		world.terminal.api.write = async (id, data) => {
			await write(id, data);
			register(runId, "after-clear");
		};

		await settled(port.send("hello"));

		expect(inputOf(runId)).toEqual([PASTE("hello")]);
	});

	it("keeps a queued message with the conversation it was written for", async () => {
		const { port, runId } = await ready();
		print(runId, SCREEN.working);
		await settled(port.send("for the old one"));

		register(runId, "after-clear");
		print(runId, SCREEN.finished);
		await tick(10_000);

		expect(inputOf(runId)).toEqual([]);
		expect(port.snapshot()).toMatchObject({ queuePaused: true, queue: [{ text: "for the old one" }] });
	});

	it("sends nothing when Claude doesn't say which session it holds", async () => {
		const { port, runId } = await ready();
		delete world.files[`/Users/dev/.claude/sessions/${sessionOf(runId).pid}.json`];

		await expect(settled(port.send("hello"))).rejects.toThrow();
		await tick(2_000);

		expect(inputOf(runId)).toEqual([]);
		expect(port.snapshot().hold).toBe("session-unknown");
	});

	it("rejects a send to an ended run", async () => {
		const { port, runId } = await ready();
		world.terminal.exit(runId.slice(4), { code: 1, killed: false });
		await tick();

		await expect(settled(port.send("hello"))).rejects.toThrow("isn't running");
		expect(port.snapshot()).toMatchObject({ state: "failed", hold: "not-running" });
	});

	it("lets a swarm worker be read but not typed into", async () => {
		const app = await load();
		const run = await startClaude(app);
		world.layout = JSON.stringify({
			refs: { [run.runId]: { runId: run.runId, workspaceId: "w", swarmRole: "worker" } },
			workspaces: { w: { id: "w", name: "Release", projectPath: PROJECT } },
		});
		const port = await open(app, run.id);

		await expect(settled(port.send("hello"))).rejects.toThrow("Swarm");
		await port.stop();

		expect(inputOf(run.runId)).toEqual([]);
		expect(port.snapshot().capabilities).toMatchObject({ send: false, stop: false });
	});
});

describe("the queue", () => {
	it("sends one message per turn, even after the port closes", async () => {
		const { port, runId, sessionId } = await ready();
		print(runId, SCREEN.working);
		expect(await settled(port.send("first"))).toBe("queued");
		await settled(port.send("second"));
		expect(inputOf(runId)).toEqual([]);
		port.close();

		print(runId, SCREEN.finished);
		await tick(8_000);
		expect(inputOf(runId)).toEqual([PASTE("first"), "\r"]);

		await tick(5_000);
		expect(inputOf(runId)).toEqual([PASTE("first"), "\r"]);

		world.transcripts.set(sessionId, { items: [userMessage("u1", "first")], ended: true });
		await tick(3_000);
		expect(inputOf(runId)).toEqual([PASTE("first"), "\r", PASTE("second"), "\r"]);
	});

	it("comes back paused after a reload, and can be edited and resumed", async () => {
		const { port, runId, id } = await ready();
		print(runId, SCREEN.working);
		await settled(port.send("later"));
		port.close();
		vi.clearAllTimers();
		world.terminal.reloadPage();
		vi.resetModules();

		const app = await load();
		print(runId, SCREEN.idle);
		const reopened = await open(app, id);
		await tick(5_000);

		expect(reopened.snapshot()).toMatchObject({ queuePaused: true, queue: [{ text: "later" }] });
		expect(inputOf(runId)).toEqual([]);

		reopened.editQueued(reopened.snapshot().queue[0].id, "edited");
		await tick(100);
		reopened.resumeQueue();
		await tick(2_000);
		expect(inputOf(runId)).toEqual([PASTE("edited"), "\r"]);
	});

	it("writes Escape only while the agent works, and pauses", async () => {
		const { port, runId } = await ready();
		await settled(port.stop());
		print(runId, SCREEN.menu);
		await settled(port.stop());
		expect(inputOf(runId)).toEqual([]);

		const { port: second, runId: other } = await ready();
		print(other, SCREEN.working);
		await settled(second.send("next"));
		await settled(second.stop());

		expect(inputOf(other)).toEqual(["\x1b"]);
		expect(second.snapshot().queuePaused).toBe(true);
	});
});

describe("the first message of a new conversation", () => {
	it.each([
		["a folder-trust screen", SCREEN.trust],
		["a sign-in screen", SCREEN.signIn],
	])("waits at %s and goes out when the composer appears", async (_screen, blocked) => {
		const app = await load();
		const started = app.chatHost.startConversation({
			projectPath: PROJECT,
			agentId: "claude",
			firstMessage: "build it",
		});
		await tick(100);
		const conversation = await started;
		const runId = conversation.runId!;
		register(runId, sessionOf(runId).metadata.sessionId);
		print(runId, blocked);
		await tick(10_000);
		expect(inputOf(runId)).toEqual([]);

		world.files["/Users/dev/.claude.json"] = JSON.stringify({
			projects: { [PROJECT]: { hasTrustDialogAccepted: true } },
		});
		app.scripts.ptyWrite(runId, "\r");
		print(runId, SCREEN.idle);
		await tick(5_000);

		expect(inputOf(runId)).toEqual(["\r", PASTE("build it"), "\r"]);
	});

	it("isn't typed before the agent has drawn anything", async () => {
		const app = await load();
		const conversation = await settled(
			app.chatHost.startConversation({ projectPath: PROJECT, agentId: "claude", firstMessage: "build it" }),
		);

		await tick(30_000);

		expect(inputOf(conversation.runId!)).toEqual([]);
	});
});
