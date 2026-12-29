import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	filesFail: false,
	installed: false,
	lsof: "",
	slowly: null as Promise<void> | null,
}));

vi.mock("@/platform/exec", () => {
	class ExecFileError extends Error {
		stderr = "";
		constructor(readonly stdout = "") {
			super("exited with code 1");
		}
	}
	return {
		ExecFileError,
		currentOs: async () => "macos",
		currentArch: async () => "arm64",
		environmentVariable: async () => "/home/me",
		pathExistsOnDisk: async () => false,
		existingFiles: async () => {
			if (state.filesFail) throw new Error("spawn failed");
			return new Set();
		},
		execFile: async (command: string, args: string[]) => {
			const { installed, slowly } = state;
			await slowly;
			if (command === "lsof") throw new ExecFileError(state.lsof);
			if (command === "git" && installed) return { stdout: "git version 2.50.0\n", stderr: "" };
			if (command === "which" && installed) return { stdout: `/bin/${args[0]}\n`, stderr: "" };
			throw new ExecFileError();
		},
	};
});
vi.mock("@/platform/folders", () => ({ appDataPath: async () => "/data", readTextFile: async () => null }));

beforeEach(() => {
	vi.resetModules();
	Object.assign(state, { filesFail: false, installed: false, lsof: "", slowly: null });
});

describe("tool scan", () => {
	it("fails once, to the caller only, and works on the next try", async () => {
		const stray: unknown[] = [];
		const listen = (error: unknown) => stray.push(error);
		process.on("unhandledRejection", listen);
		const { scanTools } = await import("@/shared/lib/environment/tool-scan");
		state.filesFail = true;

		await expect(scanTools()).rejects.toThrow("spawn failed");
		await new Promise((resolve) => setTimeout(resolve, 20));
		process.off("unhandledRejection", listen);
		expect(stray).toEqual([]);

		state.filesFail = false;
		expect((await scanTools()).tools.length).toBeGreaterThan(0);
	});

	it("keeps a tool that was read again while an older scan was still running", async () => {
		const { probeSingleTool, scanTools } = await import("@/shared/lib/environment/tool-scan");
		let finish!: () => void;
		state.slowly = new Promise((resolve) => (finish = resolve));
		const scan = scanTools(true);
		await new Promise((resolve) => setTimeout(resolve, 20));

		state.slowly = null;
		state.installed = true;
		expect((await probeSingleTool("git"))?.available).toBe(true);
		finish();

		const isGitThere = (report: Awaited<typeof scan>) => report.tools.find(({ name }) => name === "git")?.available;
		expect(isGitThere(await scan)).toBe(true);
		expect(isGitThere(await scanTools())).toBe(true);
	});
});

describe("agent list", () => {
	it("notices an agent installed while Lazify is running", async () => {
		const { listAgents } = await import("@/shared/lib/agents/agent-registry");
		expect((await listAgents()).find((agent) => agent.id === "claude")?.available).toBe(false);

		state.installed = true;

		expect((await listAgents()).find((agent) => agent.id === "claude")?.available).toBe(true);
	});
});

describe("ports", () => {
	it("lists what lsof printed even when it ends with an error", async () => {
		state.lsof = "COMMAND PID USER\nnode 42 me 23u IPv4 0x1 0t0 TCP *:3000 (LISTEN)\n";
		const { scanListeningPorts } = await import("@/shared/lib/environment/ports");

		expect(await scanListeningPorts()).toEqual([{ pid: 42, port: 3000, command: "node", address: "*" }]);
	});

	it.each([
		["127.0.0.1", "*"],
		["[::1]", "192.168.1.5"],
	])("reports the network address of a port that is also open at %s", async (local, network) => {
		const row = (address: string) => `node 42 me 23u IPv4 0x1 0t0 TCP ${address}:3000 (LISTEN)\n`;
		const { scanListeningPorts } = await import("@/shared/lib/environment/ports");

		for (const rows of [row(local) + row(network), row(network) + row(local)]) {
			state.lsof = `COMMAND PID USER\n${rows}`;
			expect(await scanListeningPorts()).toEqual([{ pid: 42, port: 3000, command: "node", address: network }]);
		}
	});
});

describe("opening an editor", () => {
	it("passes a path holding $ through unchanged", async () => {
		const { editorInvocations } = await import("@/shared/lib/environment/open-in-editor");
		const projectPath = "/w/$&app";
		const filePath = "/w/$&app/routes/$$.{line}.tsx";

		expect(editorInvocations({ projectPath, filePath, line: 3, command: "code {folder} -g {file}:{line}" })).toEqual([
			{ program: "code", args: [projectPath, "-g", `${filePath}:3`] },
		]);
	});
});
