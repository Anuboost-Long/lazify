import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { nodeFolders } from "../../../platform/node-folders";

const template = { name: "Kit", tree: [] as unknown[] };

vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));
vi.mock("@/shared/lib/scaffolding/imported-template-store", () => ({ getImportedTemplate: async () => template }));

const { createProjectFromImportedTemplate } = await import("@/shared/lib/scaffolding/workflow/prepare");

const folder = (name: string, children: unknown[] = []) => ({ name, type: "folder", children });
let base = "";
const create = () =>
	createProjectFromImportedTemplate(
		{ emitProgress: () => undefined } as never,
		{ name: "shop", baseDirectory: base, importedTemplateId: "kit", structureTree: [] } as never,
		"create-1",
	);

beforeEach(async () => {
	base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lazify-imported-")));
	template.tree = [folder("app")];
});
afterEach(() => fs.rm(base, { recursive: true, force: true }));

it("refuses a folder that is already there and leaves it alone", async () => {
	const kept = path.join(base, "shop", "app", "page.tsx");
	await fs.mkdir(path.dirname(kept), { recursive: true });
	await fs.writeFile(kept, "mine");

	await expect(create()).rejects.toThrow("Choose a different project name");
	expect(await fs.readFile(kept, "utf8")).toBe("mine");
});

it("creates the project in a folder that is free", async () => {
	expect((await create()).success).toBe(true);
	expect(await fs.readdir(path.join(base, "shop"))).toEqual(["app"]);
});

it("leaves no half-made folder behind to block the next try", async () => {
	template.tree = [folder("app"), folder("..")];

	await expect(create()).rejects.toThrow("points outside");
	expect(await fs.readdir(base)).toEqual([]);
});
