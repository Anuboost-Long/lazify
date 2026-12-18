import { describe, expect, it } from "vitest";

import { fingerprintOf, isRelevantChange, type ChangeRules } from "@/features/code-atlas/lib/scan-fingerprint";

const files = [
	{ path: "src/a.ts", size: 10, modifiedMs: 1000.4 },
	{ path: "src/b.ts", size: 20, modifiedMs: 2000 },
];

describe("scan fingerprint", () => {
	it("is the same for the same files in any order", () => {
		expect(fingerprintOf([...files].reverse(), 4)).toBe(fingerprintOf(files, 4));
	});

	it("changes when a file's size or time changes, or one is added or removed, or the analyzer changes", () => {
		const base = fingerprintOf(files, 4);
		expect(fingerprintOf([{ ...files[0], size: 11 }, files[1]], 4)).not.toBe(base);
		expect(fingerprintOf([{ ...files[0], modifiedMs: 5000 }, files[1]], 4)).not.toBe(base);
		expect(fingerprintOf(files.slice(0, 1), 4)).not.toBe(base);
		expect(fingerprintOf([...files, { path: "src/c.ts", size: 1, modifiedMs: 1 }], 4)).not.toBe(base);
		expect(fingerprintOf(files, 5)).not.toBe(base);
	});
});

const rules: ChangeRules = {
	skipped: new Set(["node_modules", ".git", "Migrations"]),
	extensions: new Set([".ts", ".tsx", ".cs", ".py"]),
	isManifest: (name) => name === "package.json" || name.endsWith(".csproj"),
	isEnvFile: (name) => /^\.env(\.[\w.-]+)?$/.test(name),
};

describe("which changes the scan cares about", () => {
	it("takes sources, manifests and env files", () => {
		for (const path of [
			"src/app/page.tsx",
			"Services/A.cs",
			"back/views.py",
			"package.json",
			"App.csproj",
			".env.local",
		])
			expect(isRelevantChange(path, rules)).toBe(true);
	});

	it("ignores dependencies, git internals, generated folders and other file types", () => {
		for (const path of [
			"node_modules/x/index.ts",
			".git/HEAD",
			"Migrations/20250101_a.cs",
			"docs/readme.md",
			"src/logo.png",
			"src/.hidden",
		])
			expect(isRelevantChange(path, rules)).toBe(false);
	});
});
