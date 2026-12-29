import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeEach, expect, it, vi } from "vitest";

import { appFolders, nodeFolders } from "../../../platform/node-folders";

vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));
vi.mock("@/platform/exec", () => ({
	environmentVariable: async () => os.homedir(),
	execFile: async () => Promise.reject(Object.assign(new Error("not a repository"), { stdout: "", stderr: "" })),
}));

const { saveImportedTemplateFromProject } = await import("@/shared/lib/scaffolding/imported-template-store");

const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lazify-odd-manifest-")));
const project = path.join(base, "project");
appFolders.data = path.join(base, "data");

beforeEach(async () => {
	await fs.mkdir(project, { recursive: true });
	await fs.writeFile(path.join(project, "index.ts"), "export {};");
});
afterAll(() => fs.rm(base, { recursive: true, force: true }));

it("saves a project whose package.json names its package manager with a number", async () => {
	await fs.writeFile(path.join(project, "package.json"), JSON.stringify({ name: "demo", packageManager: 5 }));

	const saved = await saveImportedTemplateFromProject(project, ["index.ts"], "Numbered");

	expect(saved.stackDetection.packageManager).toBe("npm");
});
