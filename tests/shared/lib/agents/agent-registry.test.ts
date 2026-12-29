import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Help = "lists" | "omits" | "fails" | "hangs";

let help: Help = "lists";
let helpRuns: { command: string; path: string | undefined }[] = [];
let kills = 0;

vi.mock("@chain/sdk", () => ({
	desktop: {
		platform: { getInfo: async () => ({ os: "macos", arch: "arm64" }) },
		processRunner: {
			run: async (
				command: string,
				args: string[],
				onOutput: (chunk: { stream: string; data: string }) => void,
				options: { env: Record<string, string> },
			) => {
				const exit = (code: number | null, stdout = "", killed = false) => {
					if (stdout) onOutput({ stream: "stdout", data: stdout });
					return { exited: Promise.resolve({ code, killed }), kill: async () => {} };
				};

				if (command === "which") return exit(0, `/opt/tools/bin/${args[0]}\n`);
				if (command === "printenv") return args[0] === "PATH" ? exit(0, "/usr/bin\n") : exit(1);
				if (args[0] !== "--help") return exit(1);

				helpRuns.push({ command, path: options.env.PATH });
				if (help === "fails") return exit(1);
				if (help === "hangs") {
					let finish: (result: { code: null; killed: boolean }) => void;
					const exited = new Promise((resolve) => (finish = resolve));
					return {
						exited,
						kill: async () => {
							kills += 1;
							finish({ code: null, killed: true });
						},
					};
				}
				return exit(0, help === "lists" ? "Options:\n      --no-daemon  Run alone\n" : "Options:\n      --help\n");
			},
		},
	},
}));

vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/app",
	readTextFile: async () => JSON.stringify([{ id: "custom-aider", label: "Aider", command: "aider" }]),
}));

const load = () => import("@/shared/lib/agents/agent-registry");
const codexArgs = async (registry: Awaited<ReturnType<typeof load>>) =>
	(await registry.getAgentDefinition("codex"))?.args;

beforeEach(() => {
	help = "lists";
	helpRuns = [];
	kills = 0;
	vi.resetModules();
});

afterEach(() => vi.useRealTimers());

describe("Codex's --no-daemon check", () => {
	it("adds the flag when the binary's help lists it, asking with its folder on the PATH", async () => {
		const registry = await load();

		expect(await registry.getAgentDefinition("codex")).toMatchObject({
			binary: "/opt/tools/bin/codex",
			args: ["--no-daemon"],
		});
		expect(helpRuns).toEqual([{ command: "/opt/tools/bin/codex", path: "/opt/tools/bin:/usr/bin" }]);
	});

	it.each(["omits", "fails"] as const)("leaves the flag out when the help %s it", async (outcome) => {
		help = outcome;

		expect(await codexArgs(await load())).toEqual([]);
		expect(helpRuns).toHaveLength(1);
	});

	it("gives up after five seconds, stops the check and leaves the flag out", async () => {
		vi.useFakeTimers();
		help = "hangs";
		const registry = await load();
		let args: string[] | undefined;
		const pending = codexArgs(registry).then((result) => (args = result));

		await vi.advanceTimersByTimeAsync(4_999);
		expect(args).toBeUndefined();
		await vi.advanceTimersByTimeAsync(1);
		await pending;

		expect(args).toEqual([]);
		expect(kills).toBe(1);

		vi.useRealTimers();
		help = "lists";
		expect(await codexArgs(registry)).toEqual(["--no-daemon"]);
	});

	it("asks again after a failed check", async () => {
		help = "fails";
		const registry = await load();
		expect(await codexArgs(registry)).toEqual([]);

		help = "lists";
		expect(await codexArgs(registry)).toEqual(["--no-daemon"]);
		expect(helpRuns).toHaveLength(2);
	});

	it.each([
		["lists", ["--no-daemon"]],
		["omits", []],
	] as const)("asks once when the help %s the flag", async (outcome, args) => {
		help = outcome;
		const registry = await load();
		expect(await codexArgs(registry)).toEqual(args);

		help = "fails";
		expect(await codexArgs(registry)).toEqual(args);
		expect(helpRuns).toHaveLength(1);
	});

	it("never asks another agent", async () => {
		const registry = await load();

		for (const id of ["claude", "gemini", "copilot", "cursor"])
			expect((await registry.getAgentDefinition(id))?.args).toEqual([]);
		await registry.getAgentDefinition("custom-aider");

		expect(helpRuns).toEqual([]);
	});

	it("isn't run by listing the agents", async () => {
		const listed = await (await load()).listAgents();

		expect(listed.find((agent) => agent.id === "codex")?.available).toBe(true);
		expect(helpRuns).toEqual([]);
	});
});
