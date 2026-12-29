import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it, vi } from "vitest";

import { appFolders, nodeFolders } from "../../../platform/node-folders";
import { execFor, runTemplatesCase, TEMPLATES_CASES } from "./templates.cases";

vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));

vi.mock("@/platform/exec", () => ({
	environmentVariable: async () => os.homedir(),
	execFile: async (command: string, args: string[]) => {
		const reply = await execFor(command, args);
		if ("fail" in reply) throw Object.assign(new Error(reply.fail), { stdout: "", stderr: reply.stderr });
		return { stdout: reply.stdout, stderr: "" };
	},
}));

const store = await import("@/shared/lib/scaffolding/imported-template-store");
const { createProject } = await import("@/shared/lib/scaffolding/workflow/create");

const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "lazify-templates-")));
appFolders.data = path.join(base, "data");

afterAll(() => fs.rm(base, { recursive: true, force: true }));

// Electron replaced the folder's own files here; Lazify Chain refuses (06-parity-matrix.md).
const REFUSED = "create into an existing folder: merges package.json, replaces scaffold roots";

// One bad file failed the whole list in Electron; here it is left out and named.
const DAMAGED = "a template file that isn't JSON";

describe("imported templates golden", () => {
	for (const testCase of TEMPLATES_CASES) {
		it(testCase.name, async () => {
			const api = {
				save: store.saveImportedTemplateFromProject,
				list: store.listImportedTemplates,
				get: store.getImportedTemplate,
				update: store.updateImportedTemplate as never,
				remove: store.deleteImportedTemplate,
				createProject: createProject as never,
			};

			const results = await runTemplatesCase(testCase, api, {
				base,
				store: path.join(appFolders.data, "imported-templates"),
			});

			if (testCase.name === REFUSED) {
				expect((results as unknown[]).at(-1)).toEqual({
					threw: "A folder already exists at <base>/workspace/my-app. Choose a different project name.",
				});
				const project = path.join(base, "workspace/my-app");
				expect(await fs.readFile(path.join(project, "components/Stale.tsx"), "utf8")).toBe("stale\n");
				expect(JSON.parse(await fs.readFile(path.join(project, "package.json"), "utf8")).name).toBe("mine");
				expect((await fs.readdir(project)).sort()).toEqual(["components", "nested", "package.json"]);
				return;
			}

			if (testCase.name === DAMAGED) {
				expect(results).toEqual(["written", [], { threw: 'Imported template "broken" was not found.' }]);
				expect((await store.listDamagedTemplates()).map((file) => path.basename(file))).toEqual(["broken.json"]);
				return;
			}

			expect(results).toMatchSnapshot();
		});
	}
});
