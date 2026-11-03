import * as ts from "typescript";
import { describe, expect, it } from "vitest";

import { analyzeTypeScript } from "@/features/code-atlas/lib/analyze-typescript";
import type { AtlasProject } from "@/features/code-atlas/lib/atlas-graph";

const project: AtlasProject = {
	id: "project:web",
	name: "web",
	dir: "web",
	kind: "frontend",
	language: "TypeScript",
	framework: "Next.js",
	evidence: [],
	analysis: "none",
	analysisVersion: 2,
};

const PAGE = [
	'import axios from "axios";',
	'import { useRouter } from "next/navigation";',
	"export default function SignIn() {",
	'  const [busy, setBusy] = useState(false);',
	"  const router = useRouter();",
	"  const handleSubmit = async (form: Form) => {",
	"    if (!form.email) return;",
	"    setBusy(true);",
	'    const res = await axios.post("/api/login", form);',
	'    localStorage.setItem("token", res.data.token);',
	"    toast.success(\"Welcome\");",
	'    router.push("/home");',
	"  };",
	"  return <button onClick={handleSubmit}>Go</button>;",
	"}",
].join("\n");

describe("what a TypeScript function does", () => {
	const output = analyzeTypeScript(ts, {
		project,
		sources: [{ path: "web/app/sign-in/page.tsx", text: PAGE }],
		packageJson: '{"dependencies":{"next":"16"}}',
		configs: new Map(),
	});
	const handler = output.nodes.find((node) => node.name === "handleSubmit");

	it("reads a handler as ordered blocks with their lines", () => {
		expect(handler?.blocks?.map(({ kind, startLine, endLine }) => [kind, startLine, endLine])).toEqual([
			["guard", 7, 7],
			["update_state", 8, 8],
			["call_out", 9, 9],
			["store_local", 10, 10],
			["notify", 11, 11],
			["navigate", 12, 12],
		]);
	});

	it("names what a block acts on and trusts only well-known names", () => {
		const blocks = Object.fromEntries((handler?.blocks ?? []).map((block) => [block.kind, block]));
		expect(blocks.update_state).toMatchObject({ subject: "Busy", confidence: "verified" });
		expect(blocks.store_local.subject).toBe("token");
		expect(blocks.navigate.subject).toBe("/home");
	});
});
