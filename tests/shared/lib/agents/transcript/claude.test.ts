import { beforeEach, describe, expect, it } from "vitest";

import { claudeItems } from "@/shared/lib/agents/transcript/claude";

import { assistant, lines, queued, result, startChain, system, text, use, user } from "./records";

const parse = (...records: Parameters<typeof lines>[0]) => claudeItems(lines(records));
const texts = (items: ReturnType<typeof parse>["items"]) =>
	items.map((item) => (item.kind === "message" ? `${item.role}: ${item.text}` : item.kind));

beforeEach(startChain);

describe("messages", () => {
	it("groups the text blocks of one reply and ends the turn", () => {
		const { items, ended } = parse(
			user("u1", "Fix it"),
			assistant("a1", "m1", { type: "thinking", thinking: "" }, "end_turn"),
			assistant("a2", "m1", text("First"), "end_turn"),
			assistant("a3", "m1", text("Second"), "end_turn"),
		);

		expect(texts(items)).toEqual(["user: Fix it", "reasoning", "assistant: First\n\nSecond"]);
		expect(ended).toBe(true);
		expect(items.every((item) => item.turnId === "u1")).toBe(true);
	});

	it("keeps real prompts and drops injected ones", () => {
		const { items } = parse(
			user("u1", "# A heading"),
			user("u2", '<pasted_content id="ab">\nDo this\n</pasted_content id="ab">'),
			user("u3", "<system-reminder>hidden</system-reminder>"),
			user("u4", "meta", { isMeta: true }),
			user("u5", "done", { origin: { kind: "task-notification" } }),
			user("u6", "<command-name>/review</command-name><command-args>12</command-args>"),
			queued("q1", "Also this"),
			queued("q2", "From a peer", "peer"),
		);

		expect(texts(items)).toEqual(["user: # A heading", "user: Do this", "user: /review 12", "user: Also this"]);
	});

	it("leaves out an abandoned branch", () => {
		const { items } = parse(
			user("u1", "Start"),
			assistant("a1", "m1", text("Ready"), "end_turn"),
			user("u2", "Old attempt", {}, "a1"),
			assistant("a2", "m2", text("Old reply"), "end_turn"),
			user("u3", "New attempt", {}, "a1"),
			assistant("a3", "m3", text("New reply"), "end_turn"),
		);

		expect(texts(items)).toEqual(["user: Start", "assistant: Ready", "user: New attempt", "assistant: New reply"]);
	});

	it("does not walk into an abandoned branch when the branch point is not loaded", () => {
		const records = lines([
			user("u2", "Old attempt", {}, "unloaded"),
			queued("q1", "Old queued"),
			user("u3", "New attempt", {}, "unloaded"),
		]);

		expect(texts(claudeItems(records, [], false).items)).toEqual(["user: New attempt"]);
	});

	it("ignores a message queued behind an abandoned result", () => {
		const { items } = parse(
			user("u1", "Start"),
			assistant("a1", "m1", use("t1", "Bash", { command: "a" })),
			result("r1", "t1", "ok"),
			queued("q1", "Old queued"),
			user("u2", "Instead", {}, "u1"),
		);

		expect(texts(items)).toEqual(["user: Start", "user: Instead"]);
	});

	it("ends the turn after a local command", () => {
		const { ended } = parse(user("u1", "<command-name>/cost</command-name>"), system("s1", "local_command"));

		expect(ended).toBe(true);
	});

	it("continues across a compaction", () => {
		const { items } = parse(
			user("u1", "Before"),
			assistant("a1", "m1", text("Reply"), "end_turn"),
			system("c1", "compact_boundary", { logicalParentUuid: "a1" }, null),
			user("s1", "This session is being continued", { isCompactSummary: true }),
			user("u2", "After"),
		);

		expect(texts(items)).toEqual(["user: Before", "assistant: Reply", "marker", "user: After"]);
	});

	it("drops housekeeping and reports unknown content", () => {
		const { items } = parse(
			user("u1", "Hi"),
			{ type: "api-request-blob", message: { content: "copy" } },
			{ type: "last-prompt", lastPrompt: "Hi" },
			{ type: "novel", uuid: "n1", parentUuid: "u1", message: { content: "x" } },
		);

		expect(items.map((item) => item.kind)).toEqual(["message", "unsupported"]);
	});

	it("turns an API error into a marker", () => {
		const failure = assistant("a1", "m1", text("Overloaded"), "stop_sequence");
		const { items, ended } = parse(user("u0", "Hi", {}, null), {
			...failure,
			parentUuid: "u0",
			isApiErrorMessage: true,
		});

		expect(items[1]).toMatchObject({ kind: "marker", marker: "error", text: "Overloaded" });
		expect(ended).toBe(true);
	});

	it("caps a long text", () => {
		const [item] = parse(user("u1", "x".repeat(70_000))).items;

		expect(item).toMatchObject({ truncated: true });
		expect(item.kind === "message" && item.text.length).toBe(65_536);
	});
});

describe("tools", () => {
	it("pairs parallel calls with their results", () => {
		const { items } = parse(
			user("u1", "Go"),
			assistant("a1", "m1", use("t1", "Bash", { command: "npm test" })),
			assistant("a2", "m1", use("t2", "Read", { file_path: "/p/a.ts" })),
			result("r1", "t1", "Error: Exit code 2\nbad", {}, "a1", true),
			result("r2", "t2", "contents", {}, "a2"),
			assistant("a3", "m2", text("Done"), "end_turn"),
		);

		expect(items.slice(1, 3)).toMatchObject([
			{ kind: "tool", status: "failed", tool: { kind: "command", target: "npm test", exitCode: 2 } },
			{ kind: "tool", status: "done", output: "contents", tool: { kind: "read", target: "/p/a.ts" } },
		]);
	});

	it("tells running, declined, stopped and unknown apart", () => {
		const running = parse(user("u1", "Go"), assistant("a1", "m1", use("t1", "Bash", { command: "sleep 9" })));
		expect(running.items[1]).toMatchObject({ status: "running" });
		expect(running.ended).toBe(false);

		startChain();
		const declined = parse(
			user("u1", "Go"),
			assistant("a1", "m1", use("t1", "Bash", { command: "rm x" })),
			result("r1", "t1", "The user doesn't want to proceed", { toolUseResult: "User rejected tool use" }, "a1", true),
			user("i1", [text("[Request interrupted by user for tool use]")]),
		);
		expect(declined.items.map((item) => (item.kind === "tool" ? item.status : item.kind))).toEqual([
			"message",
			"declined",
			"marker",
		]);
		expect(declined.ended).toBe(true);

		startChain();
		const cut = parse(
			user("u1", "Go"),
			assistant("a1", "m1", use("t1", "Bash", { command: "a" })),
			user("i1", [text("[Request interrupted by user]")]),
			user("u2", "Again"),
			assistant("a2", "m2", use("t2", "Bash", { command: "b" })),
			user("u3", "Never mind"),
		);
		expect(cut.items.flatMap((item) => (item.kind === "tool" ? [item.status] : []))).toEqual(["stopped", "unknown"]);
	});

	it("builds diffs from a patch, a new file and replaced strings", () => {
		const patch = [{ oldStart: 3, oldLines: 1, newStart: 3, newLines: 2, lines: ["-a", "+b", "+c"] }];
		const { items } = parse(
			user("u1", "Edit"),
			assistant("a1", "m1", use("t1", "Edit", { file_path: "/p/a.ts", old_string: "a", new_string: "b" })),
			result("r1", "t1", "ok", { toolUseResult: { filePath: "/p/a.ts", structuredPatch: patch } }),
			assistant("a2", "m2", use("t2", "Write", { file_path: "/p/b.ts", content: "one\ntwo\n" })),
			result("r2", "t2", "ok", {
				toolUseResult: { type: "create", filePath: "/p/b.ts", content: "one\ntwo\n", structuredPatch: [] },
			}),
			assistant("a3", "m3", use("t3", "Edit", { file_path: "/p/c.ts", old_string: "x", new_string: "y" })),
		);

		const files = items.flatMap((item) => (item.kind === "file-change" ? item.files : []));
		expect(files).toMatchObject([
			{ path: "/p/a.ts", kind: "modified", added: 2, removed: 1 },
			{ path: "/p/b.ts", kind: "added", added: 2, removed: 0 },
			{ path: "/p/c.ts", kind: "modified", added: 1, removed: 1 },
		]);
		expect(files[0].diff).toBe("--- a/p/a.ts\n+++ b/p/a.ts\n@@ -3,1 +3,2 @@\n-a\n+b\n+c");
	});

	it("reads a todo list as a plan", () => {
		const { items } = parse(
			user("u1", "Plan"),
			assistant("a1", "m1", use("t1", "TodoWrite", { todos: [{ content: "One", status: "in_progress" }] })),
		);

		expect(items[1]).toMatchObject({ kind: "plan", steps: [{ text: "One", status: "active" }] });
	});

	it("nests inline sidechain records under their call", () => {
		const { items } = parse(
			user("u1", "Delegate"),
			assistant("a1", "m1", use("t1", "Agent", { prompt: "Look around" })),
			{ ...user("s1", "Look around", {}, null), isSidechain: true },
			{ ...assistant("s2", "m9", text("Found it"), "end_turn"), isSidechain: true },
			result("r1", "t1", "report", {}, "a1"),
		);

		expect(texts(items)).toEqual(["user: Delegate", "tool", "assistant: Found it"]);
		expect(items[2].parentId).toBe("t1");
	});
});
