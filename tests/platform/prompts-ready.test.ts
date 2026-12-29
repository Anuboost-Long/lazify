import { expect, it, vi } from "vitest";

const seedBuiltinPresets = vi.fn();
const listPresets = vi.fn(async () => ["preset"]);

vi.mock("@/features/prompts/lib/preset-store", () => ({ seedBuiltinPresets, listPresets }));
vi.mock("@/features/prompts/lib/context-store", () => ({}));
vi.mock("@/features/prompts/lib/builtin-context", () => ({ seedBuiltinContext: async () => undefined }));
vi.mock("@/features/prompts/lib/prompt-builder", () => ({ buildPrompt: vi.fn() }));

it("tries the built-in prompts again after the database refused them once", async () => {
	seedBuiltinPresets.mockRejectedValueOnce(new Error("database is locked")).mockResolvedValue(undefined);
	const { listPromptPresets } = await import("@/platform/prompts");

	await expect(listPromptPresets()).rejects.toThrow("database is locked");
	await expect(listPromptPresets()).resolves.toEqual(["preset"]);
	await listPromptPresets();
	expect(seedBuiltinPresets).toHaveBeenCalledTimes(2);
});
