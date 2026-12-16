import { describe, expect, it } from "vitest";

import {
	findSubProjects,
	groupScriptsByApp,
	scriptLabel,
	splitScriptKey,
	subProjectScriptKey,
} from "@/shared/lib/environment/sub-projects";

import { memoryReader } from "../stack-detection/memory-reader";

const MANAGE = "os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'app.settings')";
const folders = async (tree: Record<string, string>) =>
	(await findSubProjects(memoryReader(tree))).map((entry) => entry.folder);

describe("findSubProjects", () => {
	it("finds nothing in a folder with no project files", async () => {
		expect(await folders({ "README.md": "" })).toEqual([]);
	});

	it("lists the root first, then deeper folders level by level", async () => {
		expect(
			await folders({
				"package.json": "{}",
				"apps/web/package.json": "{}",
				"apps/admin/package.json": "{}",
				"api/Api.csproj": "",
			}),
		).toEqual(["", "api", "apps/admin", "apps/web"]);
	});

	it("reads what kind each folder is", async () => {
		const found = await findSubProjects(
			memoryReader({
				"web/package.json": "{}",
				"api/Api.sln": "",
				"backend/manage.py": MANAGE,
				"tools/manage.py": "print(1)",
			}),
		);

		expect(found).toEqual([
			{ folder: "api", hasPackageJson: false, hasDotnet: true, hasDjango: false },
			{ folder: "backend", hasPackageJson: false, hasDotnet: false, hasDjango: true },
			{ folder: "web", hasPackageJson: true, hasDotnet: false, hasDjango: false },
		]);
	});

	it("does not search inside a sub-project, but always searches beneath the root", async () => {
		expect(await folders({ "package.json": "{}", "web/package.json": "{}", "web/inner/package.json": "{}" })).toEqual([
			"",
			"web",
		]);
	});

	it("stops two folders down and skips dependency and dot folders", async () => {
		expect(
			await folders({
				"a/b/package.json": "{}",
				"a/b/c/package.json": "{}",
				"node_modules/pkg/package.json": "{}",
				".git/hooks/package.json": "{}",
				"venv/lib/manage.py": MANAGE,
			}),
		).toEqual(["a/b"]);
	});
});

describe("script keys", () => {
	it("leaves the root's scripts unprefixed", () => {
		expect(subProjectScriptKey("", "dev")).toBe("dev");
		expect(splitScriptKey("dev")).toEqual({ folder: "", name: "dev" });
	});

	it("round-trips a folder and a name that contains a colon", () => {
		const key = subProjectScriptKey("apps/web", "django:runserver");

		expect(key).toBe("apps/web::django:runserver");
		expect(splitScriptKey(key)).toEqual({ folder: "apps/web", name: "django:runserver" });
	});
});

describe("grouping and labels", () => {
	it("groups scripts by app in first-seen order", () => {
		expect(
			groupScriptsByApp([
				["lint", "eslint ."],
				["web::dev", "vite"],
				["api::dev", "dotnet run"],
				["web::build", "vite build"],
			]),
		).toEqual([
			{ folder: "", label: ".", entries: [["lint", "eslint ."]] },
			{
				folder: "web",
				label: "web",
				entries: [
					["web::dev", "vite"],
					["web::build", "vite build"],
				],
			},
			{ folder: "api", label: "api", entries: [["api::dev", "dotnet run"]] },
		]);
	});

	it("names the root app desktop when its scripts run the chain command", () => {
		expect(
			groupScriptsByApp([
				["dev", "chain dev"],
				["website::dev", "next dev"],
			])[0].label,
		).toBe("desktop");
	});

	it("labels a prefixed script with its app and a root script plainly", () => {
		expect(scriptLabel("web::dev")).toBe("dev (web)");
		expect(scriptLabel("dev")).toBe("dev");
	});
});
