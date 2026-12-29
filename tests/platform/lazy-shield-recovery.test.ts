import { beforeEach, describe, expect, it, vi } from "vitest";

const LISTS = "/data/lazy-shield-lists.json";
const PREFERENCE = "/data/lazy-shield.json";
const goodLists = () =>
	JSON.stringify({ savedAt: Date.now(), lists: ["||ads.example^"], resources: '{"scriptlets":[],"redirects":[]}' });

let files: Record<string, string> = {};
let handlers = 0;
let rulesInPlace = false;
let scriptInPlace = false;
let refuseRemoval = false;
const setScript = vi.fn();
const setRules = vi.fn();
const get = vi.fn();

vi.mock("@chain/sdk", () => ({
	desktop: {
		http: { get },
		browserView: {
			setRules,
			setScript,
			removeRules: async () => {
				if (refuseRemoval) throw new Error("busy");
				rulesInPlace = false;
			},
			removeScript: async () => {
				scriptInPlace = false;
			},
			handleMessages: () => {
				handlers += 1;
				return () => {
					handlers -= 1;
				};
			},
		},
	},
}));
vi.mock("@/platform/folders", () => ({
	appDataPath: async () => "/data",
	readTextFile: async (path: string) => files[path] ?? null,
	writeTextFile: async (path: string, text: string) => {
		files[path] = text;
	},
}));
vi.mock("@/shared/lib/browser/shield-page.js?raw", () => ({ default: "/* page script */" }));
vi.mock("@/shared/lib/diagnostics/logger", () => ({ logError: vi.fn(), logInfo: vi.fn() }));

const load = () => import("@/platform/lazy-shield");

beforeEach(() => {
	files = { [LISTS]: goodLists() };
	handlers = 0;
	rulesInPlace = false;
	scriptInPlace = false;
	refuseRemoval = false;
	setRules.mockReset().mockImplementation(async () => {
		rulesInPlace = true;
	});
	setScript.mockReset().mockImplementation(async () => {
		scriptInPlace = true;
	});
	get.mockReset().mockResolvedValue({ ok: true, status: 200, body: '{"scriptlets":[],"redirects":[]}' });
	vi.resetModules();
});

describe("Lazy Shield when things go wrong", () => {
	it("stays on, and can be switched off again, when its rules could not be removed", async () => {
		const shield = await load();
		await shield.setLazyShield(true);

		refuseRemoval = true;
		await expect(shield.setLazyShield(false)).rejects.toThrow("busy");
		await expect(shield.getLazyShieldState()).resolves.toMatchObject({ enabled: true });

		refuseRemoval = false;
		await expect(shield.setLazyShield(false)).resolves.toMatchObject({ enabled: false });
		expect(rulesInPlace).toBe(false);
	});

	it("stays off when switched off while it is still starting", async () => {
		const shield = await load();
		const starting = shield.startLazyShield();

		await shield.setLazyShield(false);
		await starting;

		await expect(shield.getLazyShieldState()).resolves.toMatchObject({ enabled: false });
		expect(rulesInPlace).toBe(false);
		expect(JSON.parse(files[PREFERENCE])).toEqual({ enabled: false });
	});

	it("ends on the last choice when switched twice in a row, with one page listener", async () => {
		files[PREFERENCE] = JSON.stringify({ enabled: false });
		const shield = await load();
		await shield.startLazyShield();

		await Promise.all([shield.setLazyShield(true), shield.setLazyShield(true)]);
		expect(handlers).toBe(1);

		await Promise.all([shield.setLazyShield(false), shield.setLazyShield(true), shield.setLazyShield(false)]);
		expect(handlers).toBe(0);
		expect({ rulesInPlace, scriptInPlace }).toEqual({ rulesInPlace: false, scriptInPlace: false });
		expect(JSON.parse(files[PREFERENCE])).toEqual({ enabled: false });
	});

	it("doesn't go on blocking after it failed to come up", async () => {
		files[PREFERENCE] = JSON.stringify({ enabled: false });
		setScript.mockRejectedValueOnce({ code: "NATIVE_FAILURE", message: "refused" });
		const shield = await load();
		await shield.startLazyShield();

		await expect(shield.setLazyShield(true)).rejects.toMatchObject({ code: "NATIVE_FAILURE" });
		await expect(shield.getLazyShieldState()).resolves.toMatchObject({ enabled: false });
		expect(rulesInPlace).toBe(false);

		await expect(shield.setLazyShield(true)).resolves.toMatchObject({ enabled: true });
	});

	it.each([
		"{}",
		JSON.stringify({ savedAt: Date.now(), resources: "{}" }),
		JSON.stringify({ savedAt: "x", lists: [], resources: "{}" }),
	])("fetches the lists again when the saved ones are damaged: %s", async (damaged) => {
		files[LISTS] = damaged;
		const shield = await load();

		await expect(shield.getLazyShieldState()).resolves.toMatchObject({ enabled: true, ready: true });
		expect(get).toHaveBeenCalled();
	});
});
