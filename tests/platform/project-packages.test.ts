import { expect, it, vi } from "vitest";

const readTextFile = vi.fn();

vi.mock("@chain/sdk", () => ({ desktop: {} }));
vi.mock("@/platform/folders", () => ({ readTextFile, projectReader: vi.fn() }));

it("lists the packages of a package.json saved with a byte order mark", async () => {
	readTextFile.mockResolvedValue(`\uFEFF${JSON.stringify({ dependencies: { react: "^19" }, devDependencies: null })}`);
	const { listProjectPackages } = await import("@/platform/packages");

	await expect(listProjectPackages("/work/web")).resolves.toEqual([
		{ name: "react", versionSpec: "^19", isDev: false },
	]);
});
