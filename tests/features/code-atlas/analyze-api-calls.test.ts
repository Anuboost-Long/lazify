import * as ts from "typescript";
import { describe, expect, it } from "vitest";

import { analyzeTypeScript } from "@/features/code-atlas/lib/analyze-typescript";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";

const project: AtlasProject = {
	id: "project:admin",
	name: "admin",
	dir: "admin",
	kind: "frontend",
	language: "TypeScript",
	framework: "Next.js",
	evidence: [],
	analysis: "none",
	analysisVersion: 2,
};

const run = (files: Record<string, string>) =>
	analyzeTypeScript(ts, {
		project,
		sources: Object.entries(files).map(([path, text]) => ({ path, text })),
		packageJson: '{"dependencies":{"next":"16"}}',
		configs: new Map([["admin/tsconfig.json", '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }']]),
	});

const calls = (output: ReturnType<typeof run>) =>
	output.nodes.filter((node) => node.kind === "api_client_call").map((node) => node.name);
const edgeList = (output: ReturnType<typeof run>) =>
	output.edges.map((edge) => `${edge.kind} ${edge.from} -> ${edge.to}`);

const FILES = {
	"admin/api/config.ts": [
		'export const BaseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? "";',
		"type Id = string | number;",
		"const byEndpoint = (path: string) => `${BaseUrl}${path}`;",
		"const byId = (path: string, v: string | number) => `${BaseUrl}${path}/${v}`;",
		"export const EndPoints = {",
		'  motor: { tariff: byEndpoint("MotorTariff"), print: (policyId: Id) => byId("Policy/PrintTRV", policyId) },',
		"};",
	].join("\n"),
	"admin/api/helper.ts": [
		'import axios from "axios";',
		"interface Config { url: string; method: string }",
		'export const ApiServiceServer = async ({ url = "", method, params }: Config) => {',
		"  return await axios.request({ url, params, method });",
		"};",
	].join("\n"),
	"admin/api/action.ts": [
		'import { EndPoints } from "./config";',
		'import { ApiServiceServer } from "./helper";',
		'export const handleGetTariff = async () => ApiServiceServer({ url: EndPoints.motor.tariff, method: "GET" });',
		'export const printCert = async (id: string) => ApiServiceServer({ url: EndPoints.motor.print(id), method: "POST" });',
		"export const unused = () => 1;",
	].join("\n"),
	"admin/app/page.tsx": [
		'import { handleGetTariff, printCert } from "@/api/action";',
		"export default async function Home() {",
		"  const tariff = await handleGetTariff();",
		'  const handleClick = async () => { await printCert("1"); };',
		"  return <button onClick={handleClick}>x</button>;",
		"}",
	].join("\n"),
};

describe("API calls through a shared client", () => {
	const output = run(FILES);

	it("finds the shared client by data flow and reports each call where it is made", () => {
		expect(calls(output).sort()).toEqual(["GET MotorTariff", "POST Policy/PrintTRV/{id}"]);
		expect(output.nodes.some((node) => node.path === "admin/api/helper.ts" && node.kind === "api_client_call")).toBe(
			false,
		);
	});

	it("keeps the path as written and the host as an env name, never its value", () => {
		const call = output.nodes.find((node) => node.name === "POST Policy/PrintTRV/{id}");
		expect(call?.request).toEqual({
			method: "POST",
			base: { env: "NEXT_PUBLIC_BASE_URL" },
			path: "Policy/PrintTRV/{id}",
		});
		expect(call).toMatchObject({ path: "admin/api/action.ts", startLine: 4, confidence: "verified" });
	});

	it("leads from the screen to each request through calls and triggers, with evidence", () => {
		const edges = edgeList(output);
		expect(edges).toContain("calls screen:project:admin:/ -> sym:admin/api/action.ts#handleGetTariff");
		expect(edges).toContain("triggers screen:project:admin:/ -> handler:admin/app/page.tsx#Home.handleClick");
		expect(edges).toContain("calls handler:admin/app/page.tsx#Home.handleClick -> sym:admin/api/action.ts#printCert");
		const trigger = output.edges.find((edge) => edge.kind === "triggers");
		expect(trigger?.evidence).toEqual({ path: "admin/app/page.tsx", line: 5 });
	});

	it("adds no node for a function that never reaches a request", () => {
		expect(output.nodes.some((node) => node.name === "unused")).toBe(false);
	});
});

describe("direct fetch and axios calls", () => {
	const output = run({
		"admin/app/page.tsx": [
			'import axios from "axios";',
			'const API = "https://api.example.com";',
			"const http = axios.create({});",
			"export default function Page() {",
			"  const load = () => {",
			"    axios.get(`${API}/users`);",
			'    fetch("/api/x", { method: "POST" });',
			'    fetch(process.env.NEXT_PUBLIC_X + "/a");',
			'    http.delete("/items");',
			"    axios.request(buildConfig());",
			"  };",
			"  return <div onClick={load} />;",
			"}",
		].join("\n"),
	});

	it("reads method and URL from the call, and says so when it can't", () => {
		expect(calls(output).sort()).toEqual(["? (unresolved)", "DELETE /items", "GET /a", "GET /users", "POST /api/x"]);
		const byName = (name: string) => output.nodes.find((node) => node.name === name)?.request;
		expect(byName("GET /users")?.base).toEqual({ literal: "https://api.example.com" });
		expect(byName("GET /a")?.base).toEqual({ env: "NEXT_PUBLIC_X" });
		expect(byName("? (unresolved)")).toEqual({ method: null, base: null, path: null });
	});
});

describe("calls into project code that can't be followed", () => {
	it("are counted, not dropped silently", () => {
		const output = run({
			"admin/api/client.ts": "export class Client { get() { return 1; } }\nexport const client = new Client();",
			"admin/app/page.tsx":
				'import { client } from "@/api/client";\nexport default function Page() { client.get(); return <i />; }',
		});
		expect(output.unfollowedCalls).toBe(1);
	});
});

describe("literal element access and static methods", () => {
	const output = run({
		"admin/api/config.ts": 'export const EP = { status: { 401: "/s/401" } };',
		"admin/api/nav.ts": 'import axios from "axios";\nexport class Nav { static load() { return axios.get("/nav"); } }',
		"admin/app/page.tsx": [
			'import { EP } from "@/api/config";',
			'import { Nav } from "@/api/nav";',
			'import * as XLSX from "xlsx";',
			"export default function Page() {",
			"  fetch(EP.status[401]);",
			"  Nav.load();",
			"  XLSX.utils.book_new();",
			"  return <i />;",
			"}",
		].join("\n"),
	});

	it("reads a literal key and follows a static method", () => {
		expect(calls(output).sort()).toEqual(["GET /nav", "GET /s/401"]);
		expect(edgeList(output)).toContain("calls screen:project:admin:/ -> sym:admin/api/nav.ts#Nav.load");
	});

	it("does not count a package's namespace as project code", () => {
		expect(output.unfollowedCalls).toBe(0);
	});
});

describe("forwarding hooks, useCallback handlers and stable ids", () => {
	const files = (extra = "") => ({
		"admin/api/helper.ts": [
			'import axios from "axios";',
			"export const ApiService = async ({ url, method }: { url: string; method: string }) => axios.request({ url, method });",
		].join("\n"),
		"admin/hooks/useList.ts": [
			'import { ApiService } from "@/api/helper";',
			"export const useList = ({ endpoint }: { endpoint: string }) => {",
			'  const load = () => ApiService({ url: endpoint, method: "GET" });',
			"  return { load };",
			"};",
		].join("\n"),
		"admin/app/page.tsx": [
			extra,
			'import { useCallback } from "react";',
			'import { useList } from "@/hooks/useList";',
			"export default function Page() {",
			'  const list = useList({ endpoint: "/news" });',
			'  const save = useCallback(async () => { await fetch("/api/save", { method: "POST" }); }, []);',
			"  return <button onClick={save}>x</button>;",
			"}",
		].join("\n"),
	});

	it("treats a function that passes its URL parameter on to the client as a client itself", () => {
		const output = run(files());
		expect(calls(output).sort()).toEqual(["GET /news", "POST /api/save"]);
		expect(output.nodes.some((node) => node.path === "admin/hooks/useList.ts" && node.kind === "api_client_call")).toBe(
			false,
		);
	});

	it("credits a useCallback handler's request to the handler, not the component", () => {
		const output = run(files());
		expect(edgeList(output)).toContain("triggers screen:project:admin:/ -> handler:admin/app/page.tsx#Page.save");
		const owner = output.edges.find((edge) => edge.kind === "requests" && edge.to.endsWith("save#1"));
		expect(owner?.from).toBe("handler:admin/app/page.tsx#Page.save");
	});

	it("keeps every id when lines are added above", () => {
		const before = run(files()).nodes.map((node) => node.id);
		const after = run(files("// a new comment\n// and another")).nodes.map((node) => node.id);
		expect(after).toEqual(before);
	});
});
