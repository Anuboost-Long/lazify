import { beforeEach, expect, it, vi } from "vitest";

const FILE = "/data/popup-allowlist.json";
let files: Record<string, string> = {};
let readFailure: unknown = null;

vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/platform/system", () => ({ openExternalUrl: vi.fn() }));
vi.mock("@/platform/lazy-shield", () => ({ startLazyShield: async () => undefined, isBlockedPopup: () => false }));
vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/data",
	readTextFile: async (path: string) => {
		if (readFailure) throw readFailure;
		return files[path] ?? null;
	},
	writeTextFile: async (path: string, text: string) => {
		files[path] = text;
	},
}));

beforeEach(() => {
	files = {};
	readFailure = null;
	vi.resetModules();
});

it("keeps the trusted sites when they couldn't be read the first time", async () => {
	files[FILE] = JSON.stringify({ sites: ["bank.example"] });
	readFailure = { code: "UNAVAILABLE", message: "locked" };
	const { allowPopupsFrom } = await import("@/platform/browser-view");

	await allowPopupsFrom("https://login.example/");
	expect(JSON.parse(files[FILE])).toEqual({ sites: ["bank.example"] });

	readFailure = null;
	await allowPopupsFrom("https://other.example/");
	expect(JSON.parse(files[FILE]).sites.sort()).toEqual(["bank.example", "login.example", "other.example"]);
});

it("replaces a damaged list", async () => {
	files[FILE] = "{ oops";
	const { allowPopupsFrom } = await import("@/platform/browser-view");

	await allowPopupsFrom("https://login.example/");
	expect(JSON.parse(files[FILE])).toEqual({ sites: ["login.example"] });
});
