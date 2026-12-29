import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nodeFolders } from "../../../platform/node-folders";

vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));

import { reconcileProjectStructure } from "@/shared/lib/scaffolding/tree-reconciler";
import type { ProjectTreeNode } from "@/shared/types/lazify";

function file(name: string, content = ""): ProjectTreeNode {
	return { id: name, name, type: "file", source: "custom", locked: false, content, children: [] };
}

function folder(name: string, children: ProjectTreeNode[]): ProjectTreeNode {
	return { id: name, name, type: "folder", source: "custom", locked: false, children };
}

describe("reconcileProjectStructure", () => {
	let projectPath: string;

	beforeEach(async () => {
		projectPath = await fs.mkdtemp(path.join(os.tmpdir(), "lazify-reconcile-"));
	});

	afterEach(async () => {
		await fs.rm(projectPath, { recursive: true, force: true });
	});

	it("writes nested folders and file contents", async () => {
		await reconcileProjectStructure(projectPath, [folder("src", [folder("app", [file("page.tsx", "page")])])]);

		expect(await fs.readFile(path.join(projectPath, "src", "app", "page.tsx"), "utf8")).toBe("page");
	});

	it("replaces known scaffold roots instead of leaving stale files", async () => {
		await fs.mkdir(path.join(projectPath, "components"));
		await fs.writeFile(path.join(projectPath, "components", "stale.tsx"), "stale");

		await reconcileProjectStructure(projectPath, [folder("components", [file("Button.tsx", "button")])]);

		await expect(fs.stat(path.join(projectPath, "components", "stale.tsx"))).rejects.toThrow();
		expect(await fs.readFile(path.join(projectPath, "components", "Button.tsx"), "utf8")).toBe("button");
	});

	it("preserves files in roots that are not marked replaceable", async () => {
		await fs.mkdir(path.join(projectPath, "docs"));
		await fs.writeFile(path.join(projectPath, "docs", "existing.md"), "existing");

		await reconcileProjectStructure(projectPath, [folder("docs", [file("new.md", "new")])]);

		expect(await fs.readFile(path.join(projectPath, "docs", "existing.md"), "utf8")).toBe("existing");
		expect(await fs.readFile(path.join(projectPath, "docs", "new.md"), "utf8")).toBe("new");
	});

	it("merges package scripts and dependencies without replacing existing values", async () => {
		await fs.writeFile(
			path.join(projectPath, "package.json"),
			JSON.stringify({
				name: "existing-app",
				scripts: { dev: "vite" },
				dependencies: { react: "19.0.0" },
			}),
		);

		await reconcileProjectStructure(projectPath, [
			file(
				"package.json",
				JSON.stringify({
					name: "template-app",
					scripts: { dev: "template-dev", test: "vitest" },
					dependencies: { react: "18.0.0", clsx: "2.1.1" },
				}),
			),
		]);

		const packageJson = JSON.parse(await fs.readFile(path.join(projectPath, "package.json"), "utf8"));
		expect(packageJson.name).toBe("existing-app");
		expect(packageJson.scripts).toEqual({ dev: "vite", test: "vitest" });
		expect(packageJson.dependencies).toEqual({ react: "19.0.0", clsx: "2.1.1" });
	});

	it.each([
		["at the top", [file("ok.txt"), file("../outside.txt", "x")]],
		["inside a folder", [file("ok.txt"), folder("src", [file("../../outside.txt", "x")])]],
		["as a folder", [file("ok.txt"), folder("..", [file("outside.txt", "x")])]],
	])("writes nothing when a name points out of the project %s", async (_where, tree) => {
		const root = path.join(projectPath, "app");
		await fs.mkdir(root);

		await expect(reconcileProjectStructure(root, tree)).rejects.toThrow("outside the project");

		expect(await fs.readdir(projectPath)).toEqual(["app"]);
		expect(await fs.readdir(root)).toEqual([]);
	});
});
