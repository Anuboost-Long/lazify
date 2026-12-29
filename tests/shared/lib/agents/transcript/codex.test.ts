import { describe, expect, it } from "vitest";

import { codexItems } from "@/shared/lib/agents/transcript/codex";

import { completed, event, lines, response, said } from "./records";

const parse = (...records: Parameters<typeof lines>[0]) => codexItems(lines(records));
const block = (value: string) => [{ type: "text", text: value }];
const started = (turn: string) => event("task_started", { turn_id: turn });
const exec = (id: string, input: string) => response("custom_tool_call", { call_id: id, name: "exec", input });
const output = (id: string, value: string) =>
	response("custom_tool_call_output", { call_id: id, output: [{ type: "input_text", text: value }] });

describe("a turn with completed items", () => {
	it("shows each message and command once", () => {
		const { items, ended } = parse(
			started("t1"),
			said("user", "# AGENTS.md instructions for /p"),
			said("user", "<environment_context>x</environment_context>"),
			said("user", "Run tests"),
			completed("t1", { type: "UserMessage", id: "i1", content: block("Run tests") }),
			exec("c1", 'await tools.exec_command({cmd:"npm test"})'),
			completed("t1", {
				type: "CommandExecution",
				id: "i2",
				command: ["/bin/zsh", "-lc", "npm test"],
				status: "completed",
				exit_code: 0,
				aggregated_output: "ok",
				duration: { secs: 1, nanos: 500_000_000 },
			}),
			output("c1", "Script completed"),
			said("assistant", "Passed"),
			completed("t1", { type: "AgentMessage", id: "i3", content: block("Passed") }),
			event("task_complete", { turn_id: "t1" }),
		);

		expect(items).toMatchObject([
			{ kind: "message", role: "user", text: "Run tests" },
			{ kind: "tool", status: "done", output: "ok", tool: { target: "npm test", exitCode: 0, durationMs: 1500 } },
			{ kind: "message", role: "assistant", text: "Passed" },
		]);
		expect(items).toHaveLength(3);
		expect(ended).toBe(true);
	});

	it("shows a call that has not finished, and keeps message ids when the item arrives", () => {
		const early = [started("t1"), said("user", "Go")];
		const running = parse(...early, exec("c1", 'tools.exec_command({cmd:"sleep 9"})'));
		const later = parse(...early, completed("t1", { type: "UserMessage", id: "i1", content: block("Go") }));

		expect(running.items[1]).toMatchObject({ kind: "tool", status: "running", tool: { target: "sleep 9" } });
		expect(running.ended).toBe(false);
		expect(later.items[0].id).toBe(running.items[0].id);
	});

	it("shows a long command once, however late its item arrives", () => {
		const waiting = [
			started("t1"),
			exec("c1", 'tools.exec_command({cmd:"npm run \\"build\\""})'),
			output("c1", "Script running with cell ID 3"),
			completed("t1", { type: "CommandExecution", id: "other", command: ["ls"], status: "completed" }),
		];
		expect(parse(...waiting).items).toMatchObject([{ status: "running" }, { status: "done" }]);

		const { items } = parse(
			...waiting,
			completed("t1", {
				type: "CommandExecution",
				id: "slow",
				command: ["sh", "-lc", 'npm run "build"'],
				status: "completed",
			}),
		);
		expect(items).toHaveLength(2);
		expect(items.every((item) => item.kind === "tool" && item.status === "done")).toBe(true);
	});

	it("reads file changes, mcp calls and unknown items", () => {
		const { items } = parse(
			started("t1"),
			completed("t1", {
				type: "FileChange",
				id: "f",
				status: "completed",
				changes: {
					"/p/new.ts": { type: "add", content: "a\nb\n" },
					"/p/old.ts": { type: "delete", content: "a\n" },
					"/p/a.ts": { type: "update", unified_diff: "@@ -1 +1 @@\n-a\n+b\n", move_path: null },
				},
			}),
			completed("t1", { type: "McpToolCall", id: "m", server: "linear", tool: "search", arguments: { query: "bug" } }),
			completed("t1", { type: "Hologram", id: "h" }),
		);

		expect(items[0]).toMatchObject({
			kind: "file-change",
			files: [
				{ kind: "added", added: 2 },
				{ kind: "deleted", removed: 1 },
				{ kind: "modified", added: 1, removed: 1 },
			],
		});
		expect(items[1]).toMatchObject({ tool: { kind: "mcp", name: "mcp__linear__search", target: "bug" } });
		expect(items[2]).toMatchObject({ kind: "unsupported", label: "Hologram" });
	});
});

describe("older rollouts", () => {
	it("prefers the events over the response items", () => {
		const { items } = parse(
			event("user_message", { message: "Hello" }),
			said("user", "Hello"),
			event("agent_message", { message: "Hi" }),
			said("assistant", "Hi"),
		);

		expect(items.map((item) => item.kind === "message" && item.text)).toEqual(["Hello", "Hi"]);
	});

	it("reads calls, plans and an abort from response items", () => {
		const { items, ended } = parse(
			started("t1"),
			said("user", "Go"),
			response("function_call", { call_id: "a", name: "shell", arguments: '{"command":["bash","-lc","ls"]}' }),
			response("function_call_output", { call_id: "a", output: '{"output":"x","metadata":{"exit_code":1}}' }),
			response("function_call", {
				call_id: "p",
				name: "update_plan",
				arguments: '{"plan":[{"step":"One","status":"completed"}]}',
			}),
			response("custom_tool_call", {
				call_id: "b",
				name: "apply_patch",
				input: "*** Begin Patch\n*** Update File: a.ts\n@@\n-a\n+b\n*** End Patch",
			}),
			event("turn_aborted", { turn_id: "t1" }),
		);

		expect(items).toMatchObject([
			{ kind: "message" },
			{ kind: "tool", status: "failed", tool: { target: "ls", exitCode: 1 } },
			{ kind: "plan", steps: [{ text: "One", status: "done" }] },
			{ kind: "file-change", status: "stopped", files: [{ path: "a.ts", added: 1, removed: 1 }] },
			{ kind: "marker", marker: "interrupted" },
		]);
		expect(ended).toBe(true);
	});
});
