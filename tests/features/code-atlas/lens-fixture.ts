import * as ts from "typescript";

import { analyzeTypeScript } from "@/features/code-atlas/lib/analyze-typescript";
import type { AtlasGraph, AtlasProject } from "@/features/code-atlas/lib/atlas-graph";

export const project = (kind: AtlasProject["kind"]): AtlasProject => ({
	id: "project:admin",
	name: "admin",
	dir: "admin",
	kind,
	language: "TypeScript",
	framework: "Next.js",
	evidence: [],
	analysis: "calls",
	analysisVersion: 2,
});

export const FILES: Record<string, string> = {
	"admin/api/config.ts": [
		'export const BaseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? "";',
		"const byEndpoint = (path: string) => `${BaseUrl}${path}`;",
		'export const EndPoints = { tariff: byEndpoint("MotorTariff"), save: byEndpoint("Quote/Save") };',
	].join("\n"),
	"admin/api/helper.ts":
		'import axios from "axios";\nexport const Api = async ({ url, method }: { url: string; method: string }) => axios.request({ url, method });',
	"admin/api/action.ts": [
		'import { EndPoints } from "./config";',
		'import { Api } from "./helper";',
		'export const getTariff = async () => Api({ url: EndPoints.tariff, method: "GET" });',
		'export const saveQuote = async () => Api({ url: EndPoints.save, method: "POST" });',
	].join("\n"),
	"admin/components/Form.tsx": [
		'import { saveQuote } from "@/api/action";',
		"export function Form() {",
		"  const submit = async () => { await saveQuote(); };",
		"  return <button onClick={submit}>go</button>;",
		"}",
	].join("\n"),
	"admin/app/page.tsx": [
		'import { getTariff } from "@/api/action";',
		'import { Form } from "@/components/Form";',
		"export default async function Home() {",
		"  await getTariff();",
		"  return <Form />;",
		"}",
	].join("\n"),
	"admin/app/orders/[id]/page.tsx": "export default function Order() { return <i />; }",
	"admin/app/api/ping/route.ts": "export async function GET() { return Response.json({}); }",
};

export function graphOf(kind: AtlasProject["kind"] = "frontend", files = FILES): AtlasGraph {
	const output = analyzeTypeScript(ts, {
		project: project(kind),
		sources: Object.entries(files).map(([path, text]) => ({ path, text })),
		packageJson: '{"dependencies":{"next":"16"}}',
		configs: new Map([["admin/tsconfig.json", '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }']]),
	});
	return {
		project: { name: "admin", simulated: false },
		nodes: [],
		edges: [],
		districts: [],
		journeys: [],
		projects: [project(kind)],
		records: { nodes: output.nodes, edges: output.edges },
	};
}
