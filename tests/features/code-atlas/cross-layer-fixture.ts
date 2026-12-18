import * as ts from "typescript";

import { analyzePython } from "@/features/code-atlas/lib/analyze-python";
import { analyzeTypeScript } from "@/features/code-atlas/lib/analyze-typescript";
import type { AtlasGraph, AtlasProject } from "@/features/code-atlas/lib/atlas-graph";

import { pythonParser } from "./csharp-parser";

const base = { evidence: [], analysis: "calls", analysisVersion: 4, framework: "x" } satisfies Partial<AtlasProject>;
export const web: AtlasProject = {
	...base,
	id: "project:web",
	name: "web",
	dir: "web",
	kind: "frontend",
	language: "TypeScript",
};
export const api: AtlasProject = {
	...base,
	id: "project:api",
	name: "api",
	dir: "api",
	kind: "backend",
	language: "Python",
};

const CLIENT: Record<string, string> = {
	"web/lib/http.ts": [
		"export async function http(path: string, method: string) {",
		"  return fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, { method });",
		"}",
	].join("\n"),
	"web/lib/auth.ts": [
		'import { http } from "./http";',
		'export const signIn = () => http("/api/auth/sign-in/", "POST");',
		'export const me = () => http("/api/auth/me/", "GET");',
		'export const orders = (id: string) => http(`/api/orders/${id}/`, "GET");',
		'export const short = () => http("auth/sign-in/", "POST");',
		'export const nowhere = () => http("/api/unknown/", "GET");',
	].join("\n"),
	"web/app/login/page.tsx": [
		'import { signIn, me, orders, nowhere, short } from "@/lib/auth";',
		"export default async function Login() {",
		"  await signIn();",
		"  await me();",
		'  await orders("1");',
		"  await nowhere();",
		"  await short();",
		"  return <i />;",
		"}",
	].join("\n"),
};

const SERVER: Record<string, string> = {
	"api/config/settings.py":
		'ROOT_URLCONF = "config.urls"\nREST_FRAMEWORK = {"DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"]}',
	"api/config/urls.py": [
		"from django.urls import include, path",
		'urlpatterns = [path("api/auth/", include("accounts.urls")), path("api/orders/<int:pk>/", include("shop.urls"))]',
	].join("\n"),
	"api/accounts/urls.py": [
		"from django.urls import path",
		"from accounts import views",
		"urlpatterns = [",
		'    path("sign-in/", views.SignInView.as_view()),',
		'    path("me/", views.MeView.as_view()),',
		"]",
	].join("\n"),
	"api/accounts/__init__.py": "",
	"api/shop/__init__.py": "",
	"api/shop/urls.py": 'from django.urls import path\nurlpatterns = [path("", lambda r: None)]',
	"api/accounts/views.py": [
		"from rest_framework.permissions import AllowAny",
		"from rest_framework.views import APIView",
		"",
		"class SignInView(APIView):",
		"    permission_classes = [AllowAny]",
		"    def post(self, request):",
		"        return None",
		"",
		"class MeView(APIView):",
		"    def get(self, request):",
		"        return None",
	].join("\n"),
};

function clientGraph(): AtlasGraph {
	const client = analyzeTypeScript(ts, {
		project: web,
		sources: Object.entries(CLIENT).map(([path, text]) => ({ path, text })),
		packageJson: '{"dependencies":{"next":"16"}}',
		configs: new Map([["web/tsconfig.json", '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }']]),
	});
	return {
		nodes: [],
		edges: [],
		districts: [],
		journeys: [],
		project: { name: "ws", simulated: false },
		projects: [web, api],
		records: { nodes: client.nodes, edges: client.edges },
	};
}

/** A TypeScript client and a Django server in one workspace, analyzed and joined the way a scan joins them. */
export async function crossLayerGraph(): Promise<AtlasGraph> {
	const server = analyzePython(await pythonParser(), {
		project: { ...api, dir: "api" },
		sources: Object.entries(SERVER).map(([path, text]) => ({ path, text })),
		packageJson: "",
		configs: new Map(),
	});
	const graph = clientGraph();
	graph.records = {
		nodes: [...(graph.records?.nodes ?? []), ...server.nodes],
		edges: [...(graph.records?.edges ?? []), ...server.edges],
	};
	return graph;
}
