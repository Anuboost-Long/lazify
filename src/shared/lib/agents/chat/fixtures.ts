import {
	type Capabilities,
	type ChatItem,
	type ChatSnapshot,
	conversationId,
	type ConversationKey,
	type ConversationSummary,
	type SessionState,
} from "./contract";

const START = Date.UTC(2026, 11, 25, 10, 21);
const PROJECT = "/Users/me/Work/lazify";

export const terminalCapabilities: Capabilities = {
	send: true,
	streaming: false,
	respond: false,
	stop: true,
	models: false,
	effort: false,
	permissionModes: false,
	images: false,
	resume: true,
	openInMonitor: true,
};

export const structuredCapabilities: Capabilities = {
	send: true,
	streaming: true,
	respond: true,
	stop: true,
	models: true,
	effort: true,
	permissionModes: true,
	images: true,
	resume: true,
	openInMonitor: true,
};

const retryDiff = `--- a/src/retry.ts
+++ b/src/retry.ts
@@ -16,5 +16,5 @@ export async function retry(run, limit) {
 	let attempts = 0;
 
-	while (true) {
+	while (attempts++ < limit) {
 		if (await run()) return true;
 	}
`;

export const sampleItems: ChatItem[] = [
	{
		id: "u1",
		turnId: "t1",
		at: START,
		kind: "message",
		role: "user",
		text: "Fix retry handling and test it.\n\nSee @src/retry.ts",
		delivery: "accepted",
	},
	{ id: "r1", turnId: "t1", at: START + 2_000, kind: "reasoning" },
	{
		id: "a1",
		turnId: "t1",
		at: START + 4_000,
		kind: "message",
		role: "assistant",
		text: "The loop in `retry.ts` never stops when every attempt fails. I'll bound it, then run the tests.",
	},
	{
		id: "p1",
		turnId: "t1",
		kind: "plan",
		steps: [
			{ text: "Locate the loop", status: "done" },
			{ text: "Bound the retries", status: "active" },
			{ text: "Run the tests", status: "pending" },
		],
	},
	{
		id: "s1",
		turnId: "t1",
		kind: "tool",
		status: "done",
		tool: { kind: "search", name: "Grep", target: "retry" },
		output: "src/retry.ts:18\nsrc/retry.test.ts:4",
	},
	{
		id: "f1",
		turnId: "t1",
		kind: "tool",
		status: "done",
		tool: { kind: "read", name: "Read", target: "src/retry.ts" },
	},
	{
		id: "e1",
		turnId: "t1",
		kind: "file-change",
		status: "done",
		files: [{ path: "src/retry.ts", kind: "modified", added: 1, removed: 1, diff: retryDiff }],
	},
	{
		id: "c1",
		turnId: "t1",
		kind: "tool",
		status: "failed",
		tool: { kind: "command", name: "Bash", target: "npm test -- retry", exitCode: 1, durationMs: 4_200 },
		output: "FAIL src/retry.test.ts\n  expected 3 calls, got 4",
	},
	{
		id: "g1",
		turnId: "t1",
		kind: "tool",
		status: "done",
		tool: { kind: "subagent", name: "Task", target: "Check other callers of retry()" },
		output: "Two callers. Neither relies on endless retries.",
	},
	{
		id: "g1-1",
		turnId: "t1",
		parentId: "g1",
		kind: "tool",
		status: "done",
		tool: { kind: "search", name: "Grep", target: "retry(" },
	},
	{
		id: "m1",
		turnId: "t1",
		kind: "tool",
		status: "running",
		tool: { kind: "mcp", name: "mcp__linear__get_issue", target: "LAZ-142" },
	},
	{
		id: "a2",
		turnId: "t1",
		at: START + 60_000,
		kind: "message",
		role: "assistant",
		text: "Retries now stop at the limit. The test expected the old count, so I corrected it.\n\n| Before | After |\n| --- | --- |\n| Endless | 3 attempts |\n\n```ts\nwhile (attempts++ < limit) {\n\tif (await run()) return true;\n}\n```",
	},
	{ id: "k1", turnId: "t1", kind: "marker", marker: "compacted" },
	{ id: "x1", turnId: "t1", kind: "unsupported", label: "image_generation" },
];

export const approvalItem: ChatItem = {
	id: "q1",
	turnId: "t2",
	kind: "request",
	request: {
		id: "req-1",
		kind: "approval",
		raisedAt: START + 90_000,
		title: "Run a command",
		detail: "npm test -- retry",
		folder: PROJECT,
		reason: "Runs the retry tests",
		previewComplete: true,
		choices: [
			{ id: "deny", kind: "deny" },
			{ id: "once", kind: "once" },
			{ id: "always", kind: "wider", scopeLabel: "Saved to this project's settings" },
		],
	},
};

export const questionItem: ChatItem = {
	id: "q2",
	turnId: "t2",
	kind: "request",
	request: {
		id: "req-2",
		kind: "question",
		raisedAt: START + 90_000,
		questions: [
			{
				id: "limit",
				text: "How many attempts should retry() make?",
				multiple: false,
				allowOther: true,
				options: [
					{ id: "3", label: "3", description: "Matches the HTTP client" },
					{ id: "5", label: "5" },
				],
			},
		],
	},
};

export const planItem: ChatItem = {
	id: "q3",
	turnId: "t2",
	kind: "request",
	request: { id: "req-3", kind: "plan", raisedAt: START + 90_000, plan: "1. Bound the loop\n2. Update the test" },
};

export const terminalRequestItem: ChatItem = {
	id: "q4",
	turnId: "t2",
	kind: "request",
	request: { id: "req-4", kind: "terminal", raisedAt: START + 90_000 },
};

export const snapshotOf = (state: SessionState, overrides: Partial<ChatSnapshot> = {}): ChatSnapshot => ({
	state,
	driver: "terminal",
	capabilities: terminalCapabilities,
	items: sampleItems,
	hasEarlier: true,
	queue: [],
	queuePaused: false,
	hold: null,
	...overrides,
});

export const sampleSnapshots = {
	empty: snapshotOf("idle", { items: [], hasEarlier: false }),
	starting: snapshotOf("starting", { items: [], hasEarlier: false }),
	idle: snapshotOf("idle"),
	working: snapshotOf("working", { queue: [{ id: "n1", text: "Then check cancellation" }] }),
	streaming: snapshotOf("working", {
		driver: "structured",
		capabilities: structuredCapabilities,
		items: [
			...sampleItems,
			{ id: "a3", turnId: "t2", kind: "message", role: "assistant", text: "Now checking cancel", streaming: true },
		],
	}),
	waitingInTerminal: snapshotOf("waiting", { items: [...sampleItems, terminalRequestItem], hold: "terminal-prompt" }),
	waitingForApproval: snapshotOf("waiting", {
		driver: "structured",
		capabilities: structuredCapabilities,
		items: [...sampleItems, approvalItem],
	}),
	waitingForAnswer: snapshotOf("waiting", {
		driver: "structured",
		capabilities: structuredCapabilities,
		items: [...sampleItems, questionItem],
	}),
	terminalDraft: snapshotOf("idle", { hold: "terminal-draft" }),
	interrupted: snapshotOf("idle", {
		items: [...sampleItems, { id: "k2", turnId: "t2", kind: "marker", marker: "interrupted" }],
		queue: [{ id: "n1", text: "Then check cancellation" }],
		queuePaused: true,
	}),
	failed: snapshotOf("failed", { problem: "The agent exited with code 1." }),
	limited: snapshotOf("limited", { problem: "Usage limit reached", limitResetsAt: START + 3_600_000 }),
	signedOut: snapshotOf("signed-out"),
	disconnected: snapshotOf("disconnected"),
	history: snapshotOf("history-only", { hold: "not-running" }),
} satisfies Record<string, ChatSnapshot>;

const summary = (
	key: ConversationKey,
	title: string,
	overrides: Partial<ConversationSummary> = {},
): ConversationSummary => ({
	id: conversationId(key),
	key,
	projectPath: PROJECT,
	agentId: key.agentId,
	agentLabel: key.agentId === "codex" ? "Codex" : "Claude Code",
	accountId: key.accountId,
	accountLabel: key.accountId === "default" ? "Default" : "Work",
	title,
	status: "idle",
	terminalOnly: false,
	archived: false,
	updatedAt: START,
	...overrides,
});

const claude = (sessionId: string): ConversationKey => ({ agentId: "claude", accountId: "default", sessionId });
const codex = (sessionId: string): ConversationKey => ({ agentId: "codex", accountId: "work", sessionId });

export const sampleConversations: ConversationSummary[] = [
	summary(claude("s1"), "Fix retry handling", { status: "needs-you", runId: "run-1" }),
	summary(codex("s2"), "Polish the settings screen", { status: "working", runId: "run-2" }),
	summary(claude("s3"), "Release", {
		status: "working",
		runId: "run-3",
		swarm: { workspaceId: "w1", name: "Release", role: "leader" },
	}),
	summary(codex("s4"), "Release notes", {
		status: "unread",
		runId: "run-4",
		swarm: { workspaceId: "w1", name: "Release", role: "worker" },
	}),
	{
		...summary(codex("s5"), "Codex"),
		id: "run:run-5",
		key: null,
		candidates: [
			{ ...codex("s5"), title: "Review the settings copy", updatedAt: START },
			{ ...codex("s6"), title: "Tidy the release script", updatedAt: START - 600_000 },
		],
		runId: "run-5",
		status: "working",
	},
	summary(claude("s7"), "Explain how the updater decides which release to install when two channels disagree"),
	summary(claude("s8"), "Migrate the database", { status: "failed" }),
	{
		...summary(claude("s9"), "gemini"),
		id: "run:run-9",
		key: null,
		agentId: "gemini",
		agentLabel: "Gemini",
		runId: "run-9",
		terminalOnly: true,
	},
	summary(claude("s10"), "", { projectPath: "/Users/me/Work/website", updatedAt: START - 86_400_000 }),
];

export const samplePastWorkers: ConversationSummary[] = [
	summary(codex("s11"), "Widgets", { workerOf: "Home widgets balance", updatedAt: START - 3_600_000 }),
	summary(codex("s12"), "Verification", { workerOf: "Home widgets balance", updatedAt: START - 3_700_000 }),
];
