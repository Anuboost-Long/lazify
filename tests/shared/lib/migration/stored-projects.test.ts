import { expect, it, vi } from "vitest";

vi.mock("@/platform/folders", () => ({}));

const { PROJECT_LIST_KEY, storedProjects } = await import("@/shared/lib/migration/electron-local-storage");

it("keeps the good projects when one saved entry is damaged", () => {
	const saved = [
		{ id: "/w/a", projectPath: 5, projectName: null },
		null,
		{ id: "/w/b", projectPath: "/w/b", projectName: 7 },
		{ id: "/w/c", projectName: "C" },
	];

	expect(storedProjects({ [PROJECT_LIST_KEY]: JSON.stringify(saved) })).toEqual([
		{ path: "/w/a", name: "a" },
		{ path: "/w/b", name: "b" },
		{ path: "/w/c", name: "C" },
	]);
});
