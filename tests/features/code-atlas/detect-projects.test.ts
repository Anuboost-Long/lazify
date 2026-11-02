import { describe, expect, it } from "vitest";

import { detectProjects } from "@/features/code-atlas/lib/detect-projects";

const pkg = (dependencies: Record<string, string>, extra: object = {}) =>
	JSON.stringify({ dependencies, ...extra }, null, 2);

describe("detectProjects", () => {
	const projects = detectProjects(
		[
			{ path: "package.json", text: pkg({}, { workspaces: ["admin", "mobile"] }) },
			{ path: "admin/package.json", text: pkg({ next: "16", react: "19" }, { devDependencies: { typescript: "6" } }) },
			{ path: "mobile/package.json", text: pkg({ expo: "58", "react-native": "0.88", react: "19" }) },
			{ path: "back-end/manage.py", text: "#!/usr/bin/env python" },
			{ path: "back-end/requirements.txt", text: "Django==5.2\ndjangorestframework==3.18" },
			{
				path: "api/Api.csproj",
				text: '<Project Sdk="Microsoft.NET.Sdk.Web">\n<PropertyGroup><TargetFramework>net8.0</TargetFramework></PropertyGroup>',
			},
			{ path: "tools/package.json", text: pkg({ lodash: "4" }) },
		],
		"rent",
	);
	const byDir = Object.fromEntries(projects.map((project) => [project.dir, project]));

	it("finds each app from its manifest, and skips a bare workspace root", () => {
		expect(projects.map((project) => project.dir)).toEqual(["admin", "api", "back-end", "mobile", "tools"]);
	});

	it("names the framework and language", () => {
		expect(byDir.admin).toMatchObject({ kind: "frontend", framework: "Next.js", language: "TypeScript" });
		expect(byDir.mobile).toMatchObject({ kind: "frontend", framework: "Expo", language: "JavaScript" });
		expect(byDir["back-end"]).toMatchObject({
			kind: "backend",
			framework: "Django REST Framework",
			language: "Python",
		});
		expect(byDir.api).toMatchObject({ kind: "backend", framework: "ASP.NET Core (net8.0)", language: "C#" });
	});

	it("points the classification at a manifest line", () => {
		expect(byDir.admin.evidence).toEqual([{ path: "admin/package.json", line: 3 }]);
		expect(byDir["back-end"].evidence).toEqual([{ path: "back-end/requirements.txt", line: 2 }]);
	});

	it("says what is missing instead of guessing", () => {
		expect(byDir.tools.kind).toBe("unclassified");
		expect(byDir.tools.missingEvidence).toMatch(/No framework dependency/);
	});

	it("claims no analysis it doesn't do", () => {
		expect(projects.every((project) => project.analysis === "none")).toBe(true);
	});

	it("treats a manage.py alone as Django", () => {
		const [project] = detectProjects([{ path: "manage.py", text: "" }], "site");
		expect(project).toMatchObject({ id: "project:.", name: "site", framework: "Django" });
	});

	it("reports an unreadable package.json as unclassified", () => {
		const [project] = detectProjects([{ path: "web/package.json", text: "{" }], "w");
		expect(project.kind).toBe("unclassified");
	});
});
