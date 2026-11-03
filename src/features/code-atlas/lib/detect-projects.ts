import path from "@/shared/lib/path";

import type { AtlasProject, ProjectKind, SourceLocation } from "./atlas-graph";

export interface ManifestFile {
	/** Relative to the workspace root, with forward slashes. */
	path: string;
	text: string;
}

export const ANALYSIS_VERSION = 12;

const NODE_FRAMEWORKS: { dependency: string; framework: string; kind: ProjectKind }[] = [
	{ dependency: "next", framework: "Next.js", kind: "frontend" },
	{ dependency: "expo", framework: "Expo", kind: "frontend" },
	{ dependency: "react-native", framework: "React Native", kind: "frontend" },
	{ dependency: "@angular/core", framework: "Angular", kind: "frontend" },
	{ dependency: "vue", framework: "Vue", kind: "frontend" },
	{ dependency: "svelte", framework: "Svelte", kind: "frontend" },
	{ dependency: "react", framework: "React", kind: "frontend" },
	{ dependency: "@nestjs/core", framework: "NestJS", kind: "backend" },
	{ dependency: "fastify", framework: "Fastify", kind: "backend" },
	{ dependency: "express", framework: "Express", kind: "backend" },
];

const PYTHON_FRAMEWORKS: { pattern: RegExp; framework: string }[] = [
	{ pattern: /djangorestframework/i, framework: "Django REST Framework" },
	{ pattern: /(^|[^\w-])django([^\w-]|$)/i, framework: "Django" },
	{ pattern: /fastapi/i, framework: "FastAPI" },
	{ pattern: /(^|[^\w-])flask([^\w-]|$)/i, framework: "Flask" },
];

const PYTHON_MANIFESTS = new Set(["manage.py", "pyproject.toml", "requirements.txt"]);

const dirOf = path.dirname;

function lineOf(text: string, needle: string | RegExp) {
	const lines = text.split("\n");
	const index = lines.findIndex((line) => (typeof needle === "string" ? line.includes(needle) : needle.test(line)));
	return index === -1 ? 1 : index + 1;
}

function projectOf(
	dir: string,
	fields: Pick<AtlasProject, "kind" | "language" | "framework" | "evidence" | "missingEvidence">,
	workspaceName: string,
): AtlasProject {
	return {
		id: `project:${dir}`,
		name: dir === "." ? workspaceName : path.basename(dir),
		dir,
		analysis: "none",
		analysisVersion: ANALYSIS_VERSION,
		...fields,
	};
}

function fromPackageJson(file: ManifestFile, workspaceName: string): AtlasProject | null {
	let manifest: Record<string, unknown>;
	try {
		manifest = JSON.parse(file.text);
	} catch {
		return projectOf(
			dirOf(file.path),
			{
				kind: "unclassified",
				language: "JavaScript",
				evidence: [{ path: file.path, line: 1 }],
				missingEvidence: "package.json isn't valid JSON, so its dependencies couldn't be read.",
			},
			workspaceName,
		);
	}
	const dependencies = {
		...(manifest.dependencies as Record<string, string> | undefined),
		...(manifest.devDependencies as Record<string, string> | undefined),
	};
	const match = NODE_FRAMEWORKS.find(({ dependency }) => dependency in dependencies);
	const isWorkspaceRoot = Boolean(manifest.workspaces);
	if (!match && isWorkspaceRoot) return null;

	const language = "typescript" in dependencies ? "TypeScript" : "JavaScript";
	const dir = dirOf(file.path);
	if (!match)
		return projectOf(
			dir,
			{
				kind: "unclassified",
				language,
				evidence: [{ path: file.path, line: 1 }],
				missingEvidence: "No framework dependency was found in package.json.",
			},
			workspaceName,
		);

	const evidence: SourceLocation[] = [{ path: file.path, line: lineOf(file.text, `"${match.dependency}"`) }];
	return projectOf(dir, { kind: match.kind, language, framework: match.framework, evidence }, workspaceName);
}

function fromCsproj(file: ManifestFile, workspaceName: string): AtlasProject {
	const sdk = /Sdk="([^"]+)"/.exec(file.text)?.[1] ?? "";
	const target = /<TargetFramework>([^<]+)</.exec(file.text)?.[1];
	const evidence = [{ path: file.path, line: lineOf(file.text, "Sdk=") }];
	const dir = dirOf(file.path);
	const base = { language: "C#", evidence };

	if (sdk === "Microsoft.NET.Sdk.Web")
		return projectOf(
			dir,
			{ ...base, kind: "backend", framework: target ? `ASP.NET Core (${target})` : "ASP.NET Core" },
			workspaceName,
		);
	if (sdk === "Microsoft.NET.Sdk.Worker")
		return projectOf(dir, { ...base, kind: "backend", framework: ".NET Worker" }, workspaceName);
	if (sdk === "Microsoft.NET.Sdk" && /<OutputType>\s*Exe/i.test(file.text))
		return projectOf(dir, { ...base, kind: "backend", framework: ".NET console app" }, workspaceName);
	if (sdk === "Microsoft.NET.Sdk")
		return projectOf(dir, { ...base, kind: "library", framework: ".NET library" }, workspaceName);
	return projectOf(
		dir,
		{
			...base,
			kind: "unclassified",
			missingEvidence: `The project SDK "${sdk || "unknown"}" isn't one Code Atlas recognises.`,
		},
		workspaceName,
	);
}

function fromPython(dir: string, files: ManifestFile[], workspaceName: string): AtlasProject {
	const manage = files.find((file) => path.basename(file.path) === "manage.py");
	const declared = files.filter((file) => path.basename(file.path) !== "manage.py");

	for (const { pattern, framework } of PYTHON_FRAMEWORKS) {
		const file = declared.find((candidate) => pattern.test(candidate.text));
		if (file)
			return projectOf(
				dir,
				{
					kind: "backend",
					language: "Python",
					framework,
					evidence: [{ path: file.path, line: lineOf(file.text, pattern) }],
				},
				workspaceName,
			);
	}
	if (manage)
		return projectOf(
			dir,
			{ kind: "backend", language: "Python", framework: "Django", evidence: [{ path: manage.path, line: 1 }] },
			workspaceName,
		);
	return projectOf(
		dir,
		{
			kind: "unclassified",
			language: "Python",
			evidence: files.map((file) => ({ path: file.path, line: 1 })),
			missingEvidence: "No web framework (Django, FastAPI, Flask) is declared in the Python manifests.",
		},
		workspaceName,
	);
}

/**
 * Apps and packages in a workspace, found from their manifests only: a folder
 * called `api` or `screens` proves nothing. A manifest that doesn't settle
 * what a project is gives "unclassified" and says what is missing.
 */
export function detectProjects(manifests: ManifestFile[], workspaceName: string): AtlasProject[] {
	const projects: AtlasProject[] = [];
	const pythonByDir = new Map<string, ManifestFile[]>();

	for (const file of manifests) {
		const name = path.basename(file.path);
		if (name === "package.json") {
			const project = fromPackageJson(file, workspaceName);
			if (project) projects.push(project);
		} else if (name.endsWith(".csproj")) projects.push(fromCsproj(file, workspaceName));
		else if (PYTHON_MANIFESTS.has(name)) {
			const dir = dirOf(file.path);
			pythonByDir.set(dir, [...(pythonByDir.get(dir) ?? []), file]);
		}
	}
	for (const [dir, files] of pythonByDir) projects.push(fromPython(dir, files, workspaceName));

	return projects.sort((a, b) => a.dir.localeCompare(b.dir));
}
