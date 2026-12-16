import { beforeEach, describe, expect, it, vi } from "vitest";

const getJson = vi.fn();

vi.mock("@/platform/http", () => ({ getJson }));

const { searchNugetPackages } = await import("@/shared/lib/scaffolding/nuget-registry");

const found = {
	ok: true,
	status: 200,
	headers: {},
	data: {
		data: [
			{ id: "Serilog", version: "4.0.0", description: "Logging.", tags: ["log"], authors: ["Serilog Contributors"] },
		],
	},
};

describe("searchNugetPackages", () => {
	beforeEach(() => {
		getJson.mockReset();
	});

	it("maps search results to package options", async () => {
		getJson.mockResolvedValue(found);

		expect(await searchNugetPackages("seri lo")).toEqual([
			{
				name: "Serilog",
				version: "4.0.0",
				description: "Logging.",
				keywords: ["log"],
				publisher: "Serilog Contributors",
			},
		]);
		expect(getJson.mock.calls[0][0]).toContain("q=seri%20lo");
	});

	it("does not search for fewer than two characters", async () => {
		expect(await searchNugetPackages("s")).toEqual([]);
		expect(getJson).not.toHaveBeenCalled();
	});

	it("says NuGet is unreachable when the request fails", async () => {
		getJson.mockRejectedValue(new Error("network unreachable"));

		await expect(searchNugetPackages("serilog")).rejects.toThrow("Unable to reach NuGet");
	});
});
