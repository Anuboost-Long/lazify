import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it, vi } from "vitest";

import { appFolders, nodeFolders } from "../../../platform/node-folders";
import { execReply, fakeRunner, PROJECT_NAME, registryReply } from "./creation.cases";
import type { CreationCase } from "./creation.cases";

let current: CreationCase;
const missingTools = new Set<string>();

vi.mock("@chain/sdk", () => ({
	desktop: {
		folders: nodeFolders,
		http: {
			get: async (url: string) => {
				const reply = registryReply(current, url);
				if (reply === "offline") throw Object.assign(new Error("network unreachable"), { code: "NETWORK" });
				return { ok: reply.status >= 200 && reply.status < 300, status: reply.status, headers: {}, data: reply.body };
			},
		},
	},
}));

vi.mock("@/platform/exec", () => ({
	environmentVariable: async () => os.homedir(),
	execFile: async (command: string, args: string[]) => {
		if (command === "uv" || command === "dotnet") {
			if (missingTools.has(command))
				throw Object.assign(new Error(`spawn ${command} ENOENT`), { stdout: "", stderr: "" });
			return { stdout: "9.0.100\n", stderr: "" };
		}

		const reply = await execReply(current, command, args);
		if ("fail" in reply) throw Object.assign(new Error(reply.fail), { stdout: "", stderr: reply.stderr });
		return { stdout: reply.stdout, stderr: "" };
	},
}));

const { createProject } = await import("@/shared/lib/scaffolding/workflow/create");

const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lazify-route-")));
appFolders.temp = path.join(base, "app-temp");

afterAll(() => fs.rm(base, { recursive: true, force: true }));

async function create(
	testCase: CreationCase,
	extra: { route?: "starter" | "cli"; packages?: string[]; failOn?: string },
) {
	current = testCase;
	const { calls, runner } = fakeRunner();
	const commandRunner = {
		runCommand: async (request: Parameters<typeof runner.runCommand>[0]) =>
			extra.failOn && request.args.includes(extra.failOn)
				? { success: false, code: 1, stdout: "", stderr: "boom" }
				: runner.runCommand(request),
	};
	const workspace = path.join(base, String(Math.random()));
	const result = (await createProject(
		{ commandRunner, emitProgress: () => undefined } as never,
		{
			name: PROJECT_NAME,
			baseDirectory: workspace,
			sourceMode: "stack",
			templateId: testCase.templateId,
			structureTree: [],
			route: extra.route,
			packages: extra.packages,
		} as never,
	)) as { success: boolean; message: string };

	return { calls, result };
}

const installsOf = (calls: { args: string[] }[], name: string) => calls.filter((call) => call.args.includes(name));

describe("project creation route", () => {
	it("runs the framework CLI instead of cloning the starter when the CLI route is chosen", async () => {
		const { calls, result } = await create(
			{
				name: "next cli",
				templateId: "next-default",
				clone: { stderr: "fatal: must not be cloned\n" },
				registry: "latest",
			},
			{ route: "cli" },
		);

		expect(result.success).toBe(true);
		expect(calls.some((call) => call.args.some((arg) => arg.startsWith("next-app")))).toBe(true);
	});

	it("installs the chosen packages after the CLI project is created", async () => {
		const { calls, result } = await create(
			{ name: "vite packages", templateId: "vite-react", registry: "latest" },
			{ packages: ["zustand", "zod"] },
		);

		expect(result.success).toBe(true);
		expect(installsOf(calls, "zustand")).toHaveLength(1);
		expect(installsOf(calls, "zustand")[0].args).toContain("zod");
	});

	it("installs the chosen packages into a starter before its first commit", async () => {
		const { calls, result } = await create(
			{ name: "starter packages", templateId: "next-default", clone: "ok" },
			{ packages: ["zustand"] },
		);
		const order = calls.map((call) => (call.args.includes("zustand") ? "chosen" : call.command));

		expect(result.success).toBe(true);
		expect(order.indexOf("chosen")).toBeGreaterThan(-1);
		expect(order.indexOf("chosen")).toBeLessThan(order.indexOf("git"));
	});

	it("installs nothing extra when no packages are chosen", async () => {
		const { calls } = await create({ name: "no packages", templateId: "next-default", clone: "ok" }, {});

		expect(calls.map((call) => call.command)).toEqual(["npm", "git", "git", "git"]);
	});

	it("names the packages when they fail to install", async () => {
		const { result } = await create(
			{ name: "packages fail", templateId: "next-default", clone: "ok" },
			{ packages: ["zustand"], failOn: "zustand" },
		);

		expect(result.success).toBe(false);
		expect(result.message).toContain("zustand");
	});

	describe("python", () => {
		const python = {
			name: "python",
			templateId: "python-uv",
			missing: ["node", "npm", "yarn", "npx"],
		} satisfies CreationCase;

		it("creates the project with uv on a machine without Node", async () => {
			const { calls, result } = await create(python, {});

			expect(result.success).toBe(true);
			expect(calls[0]).toMatchObject({ command: "uv", args: ["init", PROJECT_NAME] });
			expect(calls.some((call) => call.command === "npm")).toBe(false);
		});

		it("adds the chosen packages without creating a virtual environment", async () => {
			const { calls } = await create(python, { packages: ["requests"] });

			expect(installsOf(calls, "requests")[0]).toMatchObject({ command: "uv", args: ["add", "--no-sync", "requests"] });
		});

		it("names the packages when uv cannot add them", async () => {
			const { result } = await create(python, { packages: ["requests"], failOn: "requests" });

			expect(result.success).toBe(false);
			expect(result.message).toContain("requests");
		});

		it("says uv is missing when it is not installed", async () => {
			missingTools.add("uv");

			await expect(create(python, {})).rejects.toThrow("uv isn't installed");
		});
	});

	describe("dotnet", () => {
		const dotnet = {
			name: "dotnet",
			templateId: "dotnet-console",
			missing: ["node", "npm", "yarn", "npx"],
		} satisfies CreationCase;

		it("creates the project with dotnet on a machine without Node", async () => {
			const { calls, result } = await create(dotnet, {});

			expect(result.success).toBe(true);
			expect(calls[0]).toMatchObject({
				command: "dotnet",
				args: ["new", "console", "--no-restore", "-o", PROJECT_NAME],
			});
			expect(calls.some((call) => call.command === "npm")).toBe(false);
		});

		it("adds a .gitignore before the first commit", async () => {
			const { calls } = await create(dotnet, {});
			const gitignore = calls.findIndex((call) => call.args.join(" ") === "new gitignore");
			const commit = calls.findIndex((call) => call.command === "git" && call.args[0] === "commit");

			expect(gitignore).toBeGreaterThan(0);
			expect(gitignore).toBeLessThan(commit);
		});

		it("adds each chosen package on its own", async () => {
			const { calls } = await create(dotnet, { packages: ["Serilog", "Dapper"] });
			const added = calls
				.filter((call) => call.command === "dotnet" && call.args[0] === "add")
				.map((call) => call.args);

			expect(added).toEqual([
				["add", "package", "Serilog"],
				["add", "package", "Dapper"],
			]);
		});

		it("names the packages when dotnet cannot add them", async () => {
			const { result } = await create(dotnet, { packages: ["Serilog"], failOn: "Serilog" });

			expect(result.success).toBe(false);
			expect(result.message).toContain("Serilog");
		});

		it("says the SDK is missing when dotnet is not installed", async () => {
			missingTools.add("dotnet");

			await expect(create(dotnet, {})).rejects.toThrow("The .NET SDK isn't installed");
			missingTools.clear();
		});
	});
});
