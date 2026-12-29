import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ExtensionProvider } from "@/shared/lib/extensions";

type Message = { id?: number; method?: string; params?: { textDocument?: { uri: string } } };

const server = vi.hoisted(() => ({
	starts: 0,
	kills: 0,
	answersInitialize: true,
	received: [] as Message[],
	print: (_message: object) => undefined as void,
	exit: () => undefined as void,
}));

vi.mock("@/platform/language-servers", () => ({
	startLanguageServer: async (
		_command: string,
		_args: string[],
		_options: object,
		onStdout: (bytes: Uint8Array) => void,
	) => {
		server.starts += 1;
		server.print = (message) => {
			const body = new TextEncoder().encode(JSON.stringify(message));
			onStdout(new TextEncoder().encode(`Content-Length: ${body.length}\r\n\r\n`));
			onStdout(body);
		};
		return {
			write: (text: string) => {
				const message = JSON.parse(text.slice(text.indexOf("\r\n\r\n") + 4)) as Message;
				server.received.push(message);
				if (message.method === "initialize" && server.answersInitialize) {
					queueMicrotask(() => server.print({ id: message.id, result: {} }));
				}
			},
			kill: () => void (server.kills += 1),
			exited: new Promise<void>((resolve) => (server.exit = resolve)),
		};
	},
}));

const { LanguageServerSession } = await import("@/shared/lib/linting/engines/lsp/session");
const { connect } = await import("@/shared/lib/linting/engines/lsp/rpc");

const provider = {
	settingsSection: "fake",
	languageIdFor: () => "typescript",
	defaultSettings: () => ({}),
	initializationOptions: async () => ({}),
} as unknown as ExtensionProvider;

const newSession = () => new LanguageServerSession(provider, { command: "x", args: [], env: {} }, "/p", 5_000, 1_000);
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
	vi.useFakeTimers();
	Object.assign(server, { starts: 0, kills: 0, answersInitialize: true, received: [] });
});
afterEach(() => vi.useRealTimers());

describe("a server that breaks while starting", () => {
	it("doesn't leave the check waiting forever when the server quits", async () => {
		server.answersInitialize = false;
		const session = newSession();
		const settled = vi.fn();
		session.diagnose("/p/a.ts", "").then(settled, settled);
		await flush();

		server.exit();
		await flush();

		expect(settled).toHaveBeenCalledOnce();
	});

	it("gives up on a server that never answers, stops it, and starts a new one next time", async () => {
		server.answersInitialize = false;
		const session = newSession();
		const settled = vi.fn();
		session.diagnose("/p/a.ts", "").then(settled, settled);

		await vi.advanceTimersByTimeAsync(5_000);

		expect(settled).toHaveBeenCalledOnce();
		expect(server.kills).toBe(1);

		server.answersInitialize = true;
		void session.diagnose("/p/a.ts", "");
		await flush();
		expect(server.starts).toBe(2);
		session.dispose();
	});
});

it("answers both when two checks of one file overlap", async () => {
	const session = newSession();
	const checks = Promise.all([session.diagnose("/p/a.ts", "1"), session.diagnose("/p/a.ts", "2")]);
	await flush();

	const uri = server.received.find((message) => message.method === "textDocument/didOpen")?.params?.textDocument?.uri;
	const finding = { message: "Bad", range: {} };
	server.print({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics: [finding] } });
	await vi.advanceTimersByTimeAsync(5_000);

	expect(await checks).toEqual([[finding], [finding]]);
	session.dispose();
});

it("reads the message that follows a broken one straight away", () => {
	const seen: string[] = [];
	const rpc = connect(() => undefined);
	rpc.onNotification((method) => seen.push(method));
	const frame = (body: string) => `Content-Length: ${body.length}\r\n\r\n${body}`;

	rpc.receive(new TextEncoder().encode(frame("{broken") + frame('{"method":"next"}')));

	expect(seen).toEqual(["next"]);
});
