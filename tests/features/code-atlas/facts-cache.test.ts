import * as ts from "typescript";
import { describe, expect, it } from "vitest";

import { analyzeCSharp } from "@/features/code-atlas/lib/analyze-csharp";
import { analyzePython } from "@/features/code-atlas/lib/analyze-python";
import { analyzeTypeScript } from "@/features/code-atlas/lib/analyze-typescript";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";
import { FactsCache } from "@/features/code-atlas/lib/facts-cache";

import { csharpParser, pythonParser } from "./csharp-parser";

const projectOf = (language: string, dir: string): AtlasProject => ({
	id: `project:${dir}`,
	name: dir,
	dir,
	kind: "backend",
	language,
	framework: "x",
	evidence: [],
	analysis: "none",
	analysisVersion: 7,
});

const asSources = (files: Record<string, string>) => Object.entries(files).map(([path, text]) => ({ path, text }));

describe("FactsCache", () => {
	it("parses a file once while its text is the same, and again when it changes", () => {
		const cache = new FactsCache();
		let parsed = 0;
		const parse = () => ({ n: ++parsed });
		const first = cache.facts("k", "a.py", "x = 1", parse);
		expect(cache.facts("k", "a.py", "x = 1", parse)).toBe(first);
		expect(parsed).toBe(1);
		cache.facts("k", "a.py", "x = 2", parse);
		expect(parsed).toBe(2);
		expect([cache.hits, cache.misses]).toEqual([1, 2]);
	});

	it("keeps kinds and paths apart, and forgets files a run did not ask for", () => {
		const cache = new FactsCache();
		let parsed = 0;
		const parse = () => ++parsed;
		cache.facts("py", "a", "t", parse);
		cache.facts("ts", "a", "t", parse);
		cache.endRun();
		cache.facts("py", "a", "t", parse);
		cache.endRun();
		cache.facts("ts", "a", "t", parse);
		expect(parsed).toBe(3);
	});
});

describe("analysis with a facts cache", () => {
	const PY: Record<string, string> = {
		"api/config/settings.py": 'ROOT_URLCONF = "config.urls"',
		"api/config/urls.py": 'from django.urls import path\nfrom shop import views\nurlpatterns = [path("a/", views.a)]',
		"api/shop/__init__.py": "",
		"api/shop/views.py": "def a(request):\n    return None",
	};

	it("gives the same Python result as an uncached run, and reparses only the changed file", async () => {
		const parser = await pythonParser();
		const run = (files: Record<string, string>, cache?: FactsCache) =>
			analyzePython(parser, {
				project: projectOf("Python", "api"),
				sources: asSources(files),
				packageJson: "",
				configs: new Map(),
				cache,
			});
		const cache = new FactsCache();
		expect(run(PY, cache)).toEqual(run(PY));
		cache.endRun();
		const missesBefore = cache.misses;
		expect(run(PY, cache)).toEqual(run(PY));
		expect(cache.misses).toBe(missesBefore);
		cache.endRun();

		const changed = { ...PY, "api/shop/views.py": "def a(request):\n    return None\n\ndef b(request):\n    return 1" };
		expect(run(changed, cache)).toEqual(run(changed));
		expect(cache.misses - missesBefore).toBe(1);
	});

	const CS: Record<string, string> = {
		"A.cs":
			'[Route("x")] [ApiController] public partial class ItemController : ControllerBase { [HttpGet] public int One() { return 1; } }',
		"B.cs": "public partial class ItemController { [Authorize] [HttpPost] public int Two() { return 2; } }",
		"Program.cs": "app.MapControllers();",
	};

	it("gives the same C# result when partial classes merge from cached parts, run after run", async () => {
		const parser = await csharpParser();
		const run = (cache?: FactsCache) =>
			analyzeCSharp(parser, {
				project: projectOf("C#", "."),
				sources: asSources(CS),
				packageJson: "",
				configs: new Map(),
				cache,
			});
		const cache = new FactsCache();
		const uncached = run();
		for (let pass = 0; pass < 3; pass++) {
			expect(run(cache)).toEqual(uncached);
			cache.endRun();
		}
		expect(cache.misses).toBe(3);
	});

	it("gives the same TypeScript result from cached files", () => {
		const files = {
			"web/app/page.tsx": "export default function Page() { return <div />; }",
			"web/app/about/page.tsx": "export default function About() { return <div />; }",
		};
		const run = (cache?: FactsCache) =>
			analyzeTypeScript(ts, {
				project: { ...projectOf("TypeScript", "web"), kind: "frontend" },
				sources: asSources(files),
				packageJson: '{"dependencies":{"next":"16"}}',
				configs: new Map(),
				cache,
			});
		const cache = new FactsCache();
		const uncached = run();
		expect(run(cache)).toEqual(uncached);
		expect(run(cache)).toEqual(uncached);
		expect(cache.hits).toBe(2);
	});
});
