import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterAll, expect, it, vi } from "vitest";

import { nodeFolders } from "../../../platform/node-folders";

let plist = "{}";

vi.mock("@chain/sdk", () => ({ desktop: { folders: nodeFolders } }));
vi.mock("@/platform/exec", () => ({
	currentOs: async () => "macos",
	ExecFileError: class extends Error {},
	execFile: async () => ({ stdout: plist, stderr: "" }),
}));

const { inspectAppBundle } = await import("@/shared/lib/dmg/inspect");
const base = await fs.mkdtemp(path.join(os.tmpdir(), "lazify-dmg-inspect-"));
afterAll(() => fs.rm(base, { recursive: true, force: true }));

it("suggests a file name without the separators a version may hold", async () => {
	const appPath = path.join(base, "Probe.app");
	await fs.mkdir(path.join(appPath, "Contents", "MacOS"), { recursive: true });
	await fs.writeFile(path.join(appPath, "Contents", "Info.plist"), "");
	plist = JSON.stringify({ CFBundleName: "Probe", CFBundleShortVersionString: "2.0/beta: 1" });

	expect(await inspectAppBundle(appPath)).toMatchObject({
		version: "2.0/beta: 1",
		suggestedFileName: "Probe-2.0beta 1.dmg",
	});
});
