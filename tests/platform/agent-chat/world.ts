import { vi } from "vitest";

import type { AccountSessionSummary } from "@/shared/lib/agents/agent-sessions";
import type { ChatItem, ConversationKey } from "@/shared/lib/agents/chat/contract";

import { createFakeTerminal } from "../fake-terminal";
import { createNodeStorage } from "../node-storage";

export const PROJECT = "/proj";

export const world = {
	terminal: createFakeTerminal(),
	storage: createNodeStorage(),
	files: {} as Record<string, string>,
	rollouts: [] as { path: string; modifiedMs: number; text: string }[],
	history: [] as AccountSessionSummary[],
	transcripts: new Map<string, { items: ChatItem[]; ended: boolean }>(),
	layout: null as string | null,
};

vi.mock("@chain/sdk", () => ({
	desktop: {
		get terminal() {
			return world.terminal.api;
		},
		get storage() {
			return world.storage;
		},
		attention: {
			isFocused: async () => true,
			notify: async () => ({ outcome: "shown" }),
			requestAttention: async () => undefined,
			onNotificationClick: () => () => undefined,
		},
	},
}));

vi.mock("@/platform/exec", () => ({
	currentOs: async () => "macos",
	environmentVariable: async (name: string) => ({ SHELL: "/bin/zsh", HOME: "/Users/dev" })[name] ?? null,
	pathExistsOnDisk: async () => false,
	execFile: async () => {
		throw new Error("not found");
	},
}));

vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/app",
	createFolder: async () => undefined,
	readTextFile: async (path: string) => world.files[path] ?? null,
	writeTextFile: async (path: string, text: string) => {
		world.files[path] = text;
	},
	projectReader: () => ({ exists: async () => false, list: async () => [], readText: async () => null }),
	listFolder: async () => [],
	listFolderTree: async (root: string) =>
		world.rollouts
			.filter((file) => file.path.startsWith(`${root}/`))
			.map(({ path, modifiedMs }) => ({ path, modifiedMs, kind: "file", size: 1 })),
	readFileSlice: async (path: string, offset: number, length: number) =>
		new TextEncoder()
			.encode(world.rollouts.find((file) => file.path === path)?.text ?? "")
			.slice(offset, offset + length),
}));

vi.mock("@/shared/lib/agents/agent-sessions", () => ({
	listAccountSessions: async () => [...world.history],
	listAgentSessions: async () => [],
}));

vi.mock("@/shared/lib/agents/transcript", () => ({
	transcriptFile: async (key: ConversationKey) => (world.transcripts.has(key.sessionId) ? key.sessionId : null),
	openTranscript: (_agentId: string, file: string) => {
		let seen = "";
		return {
			get items() {
				return world.transcripts.get(file)!.items;
			},
			hasEarlier: false,
			get lastTurnEnded() {
				return world.transcripts.get(file)!.ended;
			},
			async refresh() {
				const now = JSON.stringify(world.transcripts.get(file));
				const changed = now !== seen;
				seen = now;
				return changed;
			},
			async loadEarlier() {},
		};
	},
}));

const CLEAR = "\x1b[2J\x1b[H";
const box = (composer: string, footer = "  ? for shortcuts") =>
	["╭──────────────────────╮", `│ > ${composer}`, "╰──────────────────────╯", footer].join("\r\n");

export const SCREEN = {
	idle: `\x1b[?2004h${CLEAR}${box('\x1b[2mTry "fix the tests"\x1b[0m')}`,
	typed: `\x1b[?2004h${CLEAR}${box("half a thought")}`,
	working: `${CLEAR}· Thinking… (12s · esc to interrupt)\r\n${box("")}`,
	finished: `${CLEAR}✳ Cooked for 48s\r\n${box("")}`,
	menu: `${CLEAR}Do you want to proceed?\r\n❯ 1. Yes\r\n  2. No`,
	trust: `\x1b[?2004h${CLEAR}Do you trust the files in this folder?\r\n❯ 1. Yes, proceed\r\n  2. No, exit`,
	signIn: `\x1b[?2004h${CLEAR}Sign in to continue. Paste the code here\r\n> `,
};

export const PASTE = (text: string) => `\x1b[200~${text}\x1b[201~`;

export async function load() {
	const [agents, scripts, chat] = await Promise.all([
		import("@/platform/agents"),
		import("@/platform/scripts"),
		import("@/platform/agent-chat"),
	]);
	globalThis.lazify = {
		ptyWrite: scripts.ptyWrite,
		onPtyData: scripts.onPtyData,
		ptyBacklog: scripts.ptyBacklog,
		onScriptStatus: scripts.onScriptStatus,
		onSessionKilled: scripts.onSessionKilled,
	} as unknown as typeof globalThis.lazify;
	return { agents, scripts, chatHost: chat.chatHost };
}

export type App = Awaited<ReturnType<typeof load>>;

export function resetWorld() {
	world.terminal = createFakeTerminal();
	world.storage = createNodeStorage();
	world.files = {};
	world.rollouts = [];
	world.history = [];
	world.transcripts = new Map();
	world.layout = null;
	vi.stubGlobal("localStorage", { getItem: () => world.layout, setItem: () => undefined });
	vi.useFakeTimers();
	vi.setSystemTime(Date.UTC(2026, 9, 9, 12, 1, 0));
	vi.resetModules();
}

export const tick = (ms = 1_000) => vi.advanceTimersByTimeAsync(ms);

export async function settled<T>(pending: Promise<T>, ms = 1_000): Promise<T> {
	pending.catch(() => undefined);
	await tick(ms);
	return pending;
}

export const sessionOf = (runId: string) => world.terminal.sessions.get(runId.slice("pty-".length))!;
export const inputOf = (runId: string) => sessionOf(runId).input;
export const print = (runId: string, data: string) => world.terminal.print(runId.slice("pty-".length), data);

export function register(runId: string, sessionId: string, status?: string) {
	const session = sessionOf(runId);
	world.files[`/Users/dev/.claude/sessions/${session.pid}.json`] = JSON.stringify({
		pid: session.pid,
		cwd: PROJECT,
		startedAt: session.startedAtMs,
		sessionId,
		status,
	});
}

export async function startClaude(app: App) {
	const { runId } = await app.agents.openAgentTerminal("claude", PROJECT);
	const sessionId = sessionOf(runId).metadata.sessionId;
	register(runId, sessionId);
	world.transcripts.set(sessionId, { items: [], ended: true });
	print(runId, SCREEN.idle);
	return { runId, sessionId, id: `claude:default:${sessionId}` };
}

export function rollout(sessionId: string, modifiedMs = Date.now()) {
	const path = `/Users/dev/.codex/sessions/2026/10/09/rollout-${sessionId}.jsonl`;
	world.rollouts = [
		...world.rollouts.filter((file) => file.path !== path),
		{
			path,
			modifiedMs,
			text: `${JSON.stringify({ type: "session_meta", payload: { id: sessionId, cwd: PROJECT } })}\n`,
		},
	];
}

export const userMessage = (id: string, text: string): ChatItem => ({
	id,
	turnId: id,
	kind: "message",
	role: "user",
	text,
});

export async function listed(app: App) {
	return (await app.chatHost.listConversations({ projectPath: PROJECT })).conversations;
}

export async function open(app: App, id: string) {
	const conversation = (await listed(app)).find((candidate) => candidate.id === id)!;
	const port = app.chatHost.openConversation(conversation);
	await tick(100);
	return port;
}
