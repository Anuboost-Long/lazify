import { beforeEach, describe, expect, it, vi } from "vitest";

const pick = vi.fn();
const run = vi.fn();

vi.mock("@chain/sdk", () => ({ desktop: { folders: { pick }, processRunner: { run } } }));

const { exportPathFor, openResponseFile } = await import("@/platform/api-studio");

beforeEach(() => {
	pick.mockReset().mockResolvedValue([{ id: "g1", path: "/Users/dev/Exports" }]);
	run.mockReset();
});

describe("where an export goes", () => {
	it.each([
		["Users/Admin.json", "Users-Admin.json"],
		["../../.zshrc", "..-..-.zshrc"],
		["..", "export"],
		["", "export"],
		['it\'s "mine" $HOME ខ្មែរ.json', 'it\'s "mine" $HOME ខ្មែរ.json'],
	])("keeps %j inside the chosen folder", async (suggested, expected) => {
		await expect(exportPathFor(suggested)).resolves.toBe(`/Users/dev/Exports/${expected}`);
	});

	it("goes nowhere when the picker is cancelled", async () => {
		pick.mockResolvedValue([]);
		await expect(exportPathFor("a.json")).resolves.toBeNull();
	});
});

it("says why a response file couldn't be opened", async () => {
	run.mockRejectedValue({ code: "NOT_FOUND", message: "No such program: open" });

	await expect(openResponseFile("/tmp/a.pdf")).resolves.toBe("No such program: open");
});
