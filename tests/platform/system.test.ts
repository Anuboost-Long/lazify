import { beforeEach, describe, expect, it, vi } from "vitest";

const written = new Map<string, Uint8Array>();
let clipboardImage: Uint8Array | null;

vi.mock("@chain/sdk", () => ({
	desktop: { clipboard: { readImage: async () => clipboardImage, readText: async () => null } },
}));

vi.mock("@/platform/folders", () => ({
	appTempPath: async () => "/temp",
	createFolder: async () => {},
	writeFileBytes: async (path: string, bytes: Uint8Array) => {
		written.set(path, bytes);
	},
}));

vi.mock("@/platform/exec", () => ({ execFile: async () => ({ stdout: "", stderr: "" }) }));

const { saveClipboardImage } = await import("@/platform/system");

beforeEach(() => written.clear());

describe("saveClipboardImage", () => {
	it("saves a copied image as screenshot.png in its own temp folder", async () => {
		clipboardImage = new Uint8Array([137, 80, 78, 71]);

		const saved = await saveClipboardImage();

		expect(saved).toMatch(/^\/temp\/lazify-paste-\d+-[0-9a-f]{6}\/screenshot\.png$/);
		expect(written.get(saved ?? "")).toEqual(clipboardImage);
	});

	it("answers null and writes nothing when the clipboard holds no image", async () => {
		clipboardImage = null;

		await expect(saveClipboardImage()).resolves.toBeNull();
		expect(written.size).toBe(0);
	});
});
