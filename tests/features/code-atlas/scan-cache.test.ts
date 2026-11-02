import { describe, expect, it } from "vitest";

import { snapshotsToDelete } from "@/features/code-atlas/lib/scan-cache";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 200 * DAY;
const entry = (name: string, ageDays: number, kind: "file" | "folder" = "file") => ({
	path: `/data/code-atlas/${name}`,
	name,
	kind,
	modifiedMs: NOW - ageDays * DAY,
});

describe("snapshotsToDelete", () => {
	it("deletes scans older than 90 days and nothing recent", () => {
		const found = snapshotsToDelete([entry("old.json", 120), entry("fresh.json", 2)], NOW, "fresh.json");
		expect(found).toEqual(["/data/code-atlas/old.json"]);
	});

	it("keeps the 30 most recent in total, counting the one just saved", () => {
		const many = Array.from({ length: 40 }, (_, index) => entry(`p${index}.json`, index + 1));
		const found = snapshotsToDelete([...many, entry("now.json", 0)], NOW, "now.json");
		expect(found).toHaveLength(41 - 30);
		expect(found).toContain("/data/code-atlas/p39.json");
		expect(found).not.toContain("/data/code-atlas/p0.json");
	});

	it("never deletes the file just saved, a folder, or a file that isn't a saved scan", () => {
		const found = snapshotsToDelete(
			[entry("now.json", 400), entry("notes.txt", 400), entry("sub", 400, "folder")],
			NOW,
			"now.json",
		);
		expect(found).toEqual([]);
	});
});
