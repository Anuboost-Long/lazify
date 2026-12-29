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

const { listDamagedTemplates, listImportedTemplates, saveImportedTemplateFromProject } =
	await import("@/shared/lib/scaffolding/imported-template-store");

const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lazify-damaged-templates-")));
const project = path.join(base, "project");
appFolders.data = path.join(base, "data");
const folder = path.join(appFolders.data, "imported-templates");

const put = (name: string, content: string | Uint8Array) => fs.writeFile(path.join(folder, name), content);
const save = (name?: string) => saveImportedTemplateFromProject(project, ["index.ts"], name);
const names = async () => (await listImportedTemplates()).map(({ name }) => name);

beforeEach(async () => {
	await fs.rm(folder, { recursive: true, force: true });
	await fs.mkdir(folder, { recursive: true });
	await fs.mkdir(project, { recursive: true });
	await fs.writeFile(path.join(project, "index.ts"), "export {};");
});
afterAll(() => fs.rm(base, { recursive: true, force: true }));

it.each([
	["cut short", '{"id":"shop","name":"Sh'],
	["empty", ""],
	["not an object", "null"],
	["a list", "[]"],
	["named with a number", '{"id":"shop","name":5}'],
	["dated with a number", '{"id":"shop","savedAt":5}'],
	["holding a broken tree", '{"id":"shop","tree":[null]}'],
	["holding a broken file list", '{"id":"shop","structure":{"files":{},"folders":[],"tree":[]}}'],
])("leaves out a file that is %s, and shows the rest", async (_, content) => {
	await save("Good");
	await put("shop.json", content);

	expect(await names()).toEqual(["Good"]);
	expect(await listDamagedTemplates()).toEqual([path.join(folder, "shop.json")]);
});

it("keeps a damaged file's name, so a new template can't replace it", async () => {
	await put("shop.json", "{ nope");
	await put("laz-temp-001.json", "{ nope");

	expect((await save("Shop")).id).toBe("shop-2");
	expect((await save()).name).toBe("laz-temp-002");
	expect(await fs.readFile(path.join(folder, "shop.json"), "utf8")).toBe("{ nope");
	expect(await fs.readFile(path.join(folder, "laz-temp-001.json"), "utf8")).toBe("{ nope");
	expect(await listDamagedTemplates()).toHaveLength(2);
});

it("does not replace a good template whose file is named differently from its id", async () => {
	await put("Shop.json", '{"id":"older","name":"Older"}');

	expect((await save("Shop")).id).toBe("shop-2");
	expect((await names()).sort()).toEqual(["Older", "Shop"]);
});
