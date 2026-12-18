import * as ts from "typescript";
import { describe, expect, it } from "vitest";

import { analyzeTypeScript } from "@/features/code-atlas/lib/analyze-typescript";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";
import { fileRoute, preferredVariant } from "@/features/code-atlas/lib/file-routes";

const project = (dir: string, framework: string): AtlasProject => ({
	id: `project:${dir}`,
	name: dir,
	dir,
	kind: "frontend",
	language: "TypeScript",
	framework,
	evidence: [],
	analysis: "none",
	analysisVersion: 1,
});

const run = (
	dir: string,
	framework: string,
	files: Record<string, string>,
	packageJson: string,
	configs: Record<string, string> = {},
) =>
	analyzeTypeScript(ts, {
		project: project(dir, framework),
		sources: Object.entries(files).map(([path, text]) => ({ path, text })),
		packageJson,
		configs: new Map(Object.entries(configs)),
	});

const names = (output: ReturnType<typeof run>, kind: string) =>
	output.nodes.filter((node) => node.kind === kind).map((node) => node.name);

describe("fileRoute", () => {
	it("reads Next app router conventions", () => {
		expect(fileRoute("next-app", "app/(shop)/orders/[id]/page.tsx")).toEqual({ kind: "screen", route: "/orders/[id]" });
		expect(fileRoute("next-app", "app/page.tsx")).toEqual({ kind: "screen", route: "/" });
		expect(fileRoute("next-app", "app/api/ping/route.ts")).toEqual({ kind: "endpoint", route: "/api/ping" });
		expect(fileRoute("next-app", "app/layout.tsx")).toBeNull();
		expect(fileRoute("next-app", "app/@modal/login/page.tsx")).toBeNull();
		expect(fileRoute("next-app", "components/page.tsx")).toBeNull();
	});

	it("reads Next pages router and Expo Router conventions", () => {
		expect(fileRoute("next-pages", "pages/index.tsx")).toEqual({ kind: "screen", route: "/" });
		expect(fileRoute("next-pages", "pages/api/users.ts")).toEqual({ kind: "endpoint", route: "/api/users" });
		expect(fileRoute("next-pages", "pages/_app.tsx")).toBeNull();
		expect(fileRoute("expo-router", "src/app/_layout.tsx")).toBeNull();
		expect(fileRoute("expo-router", "src/app/(tabs)/explore.web.tsx")).toEqual({ kind: "screen", route: "/explore" });
		expect(fileRoute("expo-router", "src/app/+not-found.tsx")).toBeNull();
		expect(fileRoute("expo-router", "src/app/hello+api.ts")).toBeNull();
		expect(preferredVariant(["src/app/a.web.tsx", "src/app/a.tsx"])).toBe("src/app/a.tsx");
	});
});

describe("analyzeTypeScript: Next.js app router", () => {
	const output = run(
		"admin",
		"Next.js",
		{
			"admin/app/page.tsx":
				'import { Header } from "@/components";\nexport default function Home() {\n  return <div><Header /><Missing /></div>;\n}',
			"admin/app/orders/[id]/page.tsx": 'import Card from "@/components/Card";\nexport default () => <Card />;',
			"admin/app/api/ping/route.ts": "export async function GET() { return Response.json({}); }",
			"admin/components/index.ts": 'export * from "./Header";',
			"admin/components/Header.tsx":
				'import Card from "./Card";\nexport const Header = () => <header><Card /></header>;',
			"admin/components/Card.tsx": "export default function Card() { return <section />; }",
		},
		'{"dependencies":{"next":"16"}}',
		{ "admin/tsconfig.json": '{ // comment\n "compilerOptions": { "paths": { "@/*": ["./*"] }, }, }' },
	);

	it("finds screens from the folder layout and an endpoint from route.ts", () => {
		expect(names(output, "screen")).toEqual(["/", "/orders/[id]"]);
		expect(names(output, "http_endpoint")).toEqual(["GET /api/ping"]);
	});

	it("links a tag to its component through an alias and a barrel file, with the line", () => {
		const edge = output.edges.find((candidate) => candidate.from === "screen:project:admin:/");
		expect(edge).toMatchObject({
			kind: "renders",
			to: "comp:admin/components/Header.tsx#Header",
			confidence: "verified",
			evidence: { path: "admin/app/page.tsx", line: 3 },
		});
		expect(output.edges.map((candidate) => `${candidate.from} -> ${candidate.to}`)).toContain(
			"comp:admin/components/Header.tsx#Header -> comp:admin/components/Card.tsx#Card",
		);
	});

	it("invents no edge for a tag it can't resolve", () => {
		expect(output.edges.some((edge) => edge.to.includes("Missing"))).toBe(false);
		expect(output.edges).toHaveLength(3);
	});

	it("lists a component once, and not as its screen", () => {
		expect(names(output, "component").sort()).toEqual(["Card", "Header"]);
	});
});

describe("analyzeTypeScript: Expo Router", () => {
	it("collapses platform variants into one screen and skips layouts", () => {
		const output = run(
			"mobile",
			"Expo",
			{
				"mobile/src/app/_layout.tsx": "export default function Layout() { return <></>; }",
				"mobile/src/app/index.tsx": "export default function Home() { return <></>; }",
				"mobile/src/app/explore.tsx": "export default function Explore() { return <></>; }",
				"mobile/src/app/explore.web.tsx": "export default function ExploreWeb() { return <></>; }",
			},
			'{"dependencies":{"expo-router":"6"}}',
		);
		expect(names(output, "screen")).toEqual(["/", "/explore"]);
		expect(output.nodes.find((node) => node.name === "/explore")?.path).toBe("mobile/src/app/explore.tsx");
	});
});

describe("analyzeTypeScript: React Router", () => {
	const files = {
		"src/app-routes.ts": 'export const APP_ROUTES = { home: "/", users: { list: "/users" } } as const;',
		"src/pages/Home.tsx": "export default function Home() { return <main />; }",
		"src/pages/Users.tsx": "export function Users() { return <main />; }",
		"src/App.tsx": [
			'import { Route, Routes } from "react-router-dom";',
			'import { APP_ROUTES } from "./app-routes";',
			'import Home from "./pages/Home";',
			'import { Users } from "./pages/Users";',
			"const computed = () => window.location.pathname;",
			"export function App() {",
			"  return (",
			"    <Routes>",
			"      <Route path={APP_ROUTES.home} element={<Home />} />",
			"      <Route path={APP_ROUTES.users.list} element={<Users />} />",
			'      <Route path="/admin">',
			'        <Route path="reports" element={<Users />} />',
			"      </Route>",
			"      <Route path={APP_ROUTES.users.list.slice(1) + 'x'} element={<Home />} />",
			"      <Route path={computed()} element={<Home />} />",
			"      <Route path={APP_ROUTES.home.slice(1)} element={<Home />} />",
			"    </Routes>",
			"  );",
			"}",
		].join("\n"),
	};
	const output = run(".", "React", files, '{"dependencies":{"react-router-dom":"7"}}');

	it("reads literal paths, constants through imports, and nested paths", () => {
		expect(names(output, "screen").sort()).toEqual([
			"/",
			"/admin/reports",
			"/users",
			"Unresolved path",
			"Unresolved path",
		]);
	});

	it("marks a computed path inferred and says why", () => {
		const screen = output.nodes.find((node) => node.name === "Unresolved path" && node.startLine === 15);
		expect(screen).toMatchObject({ confidence: "inferred", path: "src/App.tsx" });
		expect(screen?.summary).toMatch(/computed at run time/);
	});

	it("anchors each screen at its Route and links it to the page it renders", () => {
		const edge = output.edges.find((candidate) => candidate.from === "screen:project:.:/users");
		expect(edge).toMatchObject({
			to: "comp:src/pages/Users.tsx#Users",
			evidence: { path: "src/App.tsx", line: 10 },
		});
	});
});

describe("analyzeTypeScript: redirects and lazy routes", () => {
	const output = run(
		".",
		"React",
		{
			"src/pages/Home.tsx": "export function Home() { return <Card />; }",
			"src/pages/Card.tsx": "export default function Card() { return <i />; }",
			"src/pages/Plain.tsx": "export function Plain() { return <b />; }",
			"src/pages/Then.tsx": "export function Then() { return <Card />; }",
			"src/App.tsx": [
				'import { lazy } from "react";',
				'import { Navigate, Route, Routes } from "react-router-dom";',
				'import Card from "./pages/Card";',
				'const Home = lazy(async () => ({ default: (await import("./pages/Home")).Home }));',
				'const Plain = lazy(() => import("./pages/Card"));',
				'const Then = lazy(() => import("./pages/Then").then((m) => ({ default: m.Then })));',
				"export const App = () => (",
				"  <Routes>",
				'    <Route path="/" element={<Home />} />',
				'    <Route path="/plain" element={<Plain />} />',
				'    <Route path="/then" element={<Then />} />',
				'    <Route path="/old" element={<Navigate to="/" replace />} />',
				"  </Routes>",
				");",
			].join("\n"),
		},
		'{"dependencies":{"react-router-dom":"7"}}',
	);
	const renders = (route: string) =>
		output.edges.filter((edge) => edge.from === `screen:project:.:${route}`).map((edge) => edge.to);

	it("does not list a redirect as a screen", () => {
		expect(names(output, "screen").sort()).toEqual(["/", "/plain", "/then"]);
	});

	it("follows lazy() through a literal import to the component it loads", () => {
		expect(renders("/")).toEqual(["comp:src/pages/Home.tsx#Home"]);
		expect(renders("/plain")).toEqual(["comp:src/pages/Card.tsx#Card"]);
		expect(renders("/then")).toEqual(["comp:src/pages/Then.tsx#Then"]);
	});
});
