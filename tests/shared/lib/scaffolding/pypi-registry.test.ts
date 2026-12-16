import { beforeEach, describe, expect, it, vi } from "vitest";

const getJson = vi.fn();

vi.mock("@/platform/http", () => ({ getJson }));

const { searchPypiPackages } = await import("@/shared/lib/scaffolding/pypi-registry");

const found = {
	ok: true,
	status: 200,
	headers: {},
	data: { info: { name: "requests", version: "2.32.3", summary: "HTTP for Humans.", author: "Kenneth Reitz" } },
};

describe("searchPypiPackages", () => {
	beforeEach(() => {
		getJson.mockReset();
	});

	it("returns the package whose name matches", async () => {
		getJson.mockResolvedValue(found);

		expect(await searchPypiPackages(" requests ")).toEqual([
			{
				name: "requests",
				version: "2.32.3",
				description: "HTTP for Humans.",
				keywords: [],
				publisher: "Kenneth Reitz",
			},
		]);
		expect(getJson.mock.calls[0][0]).toBe("https://pypi.org/pypi/requests/json");
	});

	it("returns nothing for a name PyPI does not have", async () => {
		getJson.mockResolvedValue({ ok: false, status: 404, headers: {}, data: null });

		expect(await searchPypiPackages("not-a-real-package")).toEqual([]);
	});

	it("does not call PyPI for text that is not a package name", async () => {
		expect(await searchPypiPackages("../etc/passwd")).toEqual([]);
		expect(getJson).not.toHaveBeenCalled();
	});

	it("says PyPI is unreachable when the request fails", async () => {
		getJson.mockRejectedValue(new Error("network unreachable"));

		await expect(searchPypiPackages("requests")).rejects.toThrow("Unable to reach PyPI");
	});
});
