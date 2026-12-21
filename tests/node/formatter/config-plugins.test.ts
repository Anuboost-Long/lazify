import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, expect, it } from "vitest";

import { withResolvedPlugins } from "../../../node/formatter/config-plugins";
import { isFormattable } from "../../../node/formatter/project-formatter";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "lazify-plugins-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

function project(config: object) {
	const folder = fs.mkdtempSync(path.join(root, "p-"));
	const plugin = path.join(folder, "node_modules", "prettier-plugin-demo");
	fs.mkdirSync(plugin, { recursive: true });
	fs.writeFileSync(path.join(plugin, "package.json"), '{"name":"prettier-plugin-demo","main":"index.js"}');
	fs.writeFileSync(path.join(plugin, "index.js"), "module.exports = {};");
	fs.writeFileSync(path.join(folder, ".prettierrc"), JSON.stringify(config));
	fs.writeFileSync(path.join(folder, "a.ts"), "const a = 1;\n");
	return { file: path.join(folder, "a.ts"), plugin: path.join(plugin, "index.js") };
}

it("points a plugin named in the project's config at the copy the project installed", async () => {
	const { file, plugin } = project({ semi: false, plugins: ["prettier-plugin-demo"] });
	const resolved = await withResolvedPlugins({ semi: false, plugins: ["prettier-plugin-demo"] }, file);
	expect(resolved).toEqual({ semi: false, plugins: [fs.realpathSync(plugin)] });
});

it("leaves a config with no plugins as it is", async () => {
	const { file } = project({ semi: false });
	const options = { semi: false };
	expect(await withResolvedPlugins(options, file)).toBe(options);
	expect(await withResolvedPlugins(null, file)).toBeNull();
});

it("keeps a plugin it cannot find by name, so Prettier reports it", async () => {
	const { file } = project({ plugins: ["prettier-plugin-missing"] });
	expect(await withResolvedPlugins({ plugins: ["prettier-plugin-missing"] }, file)).toEqual({
		plugins: ["prettier-plugin-missing"],
	});
});

it("still formats a file when the project's config names a plugin, from a folder that cannot see it", async () => {
	const { file } = project({ plugins: ["prettier-plugin-demo"] });
	expect(await isFormattable(path.dirname(file), file)).toBe(true);
});
