import { describe, expect, it, vi } from "vitest";

import { renderContext } from "@/features/prompts/lib/context-types";
import { formatRequirements, titleFrom } from "@/features/prompts/lib/requirement-normalizer";
import { renderTemplate } from "@/features/prompts/lib/template-renderer";

import { createNodeStorage } from "../../platform/node-storage";

const storage = createNodeStorage();

vi.mock("@chain/sdk", () => ({ desktop: { storage } }));

describe("placeholders", () => {
	it("treats a name every object carries as unknown", () => {
		expect(renderTemplate("{{constructor}}\nA {{constructor}} B", {})).toBe("A  B\n");
	});

	it("keeps written text that ends with a colon when the next value is empty", () => {
		const rendered = renderTemplate("{{task_description}}\n{{task_notes}}", {
			task_description: "Do the following:",
			task_notes: "",
		});

		expect(rendered).toBe("Do the following:\n");
	});

	it("keeps a heading when only the first of its values is empty", () => {
		const template = "Rules:\n{{global_rules}}\n{{project_rules}}\nEnd";

		expect(renderTemplate(template, { global_rules: "", project_rules: "- Use pnpm" })).toBe(
			"Rules:\n- Use pnpm\nEnd\n",
		);
		expect(renderTemplate(template, { global_rules: "", project_rules: "" })).toBe("End\n");
	});

	it("puts $ patterns, nested placeholders and Khmer in as written", () => {
		const value = "$& $1 $$ {{task_notes}} សួស្តី";

		expect(renderTemplate("{{task_name}} / {{task_name}}", { task_name: value, task_notes: "x" })).toBe(
			`${value} / ${value}\n`,
		);
	});

	it("handles very long text", () => {
		const long = "- ក\n".repeat(200_000);

		expect(renderTemplate("Task:\n{{task}}", { task: long })).toBe(`Task:\n${long.trim()}\n`);
	});
});

describe("text in other scripts", () => {
	it("adds no full stop after a Khmer or Chinese one", () => {
		expect(formatRequirements(["បន្ថែមប៊ូតុង។", "添加按钮。", "添加吗？", "add a button"])).toBe(
			"- បន្ថែមប៊ូតុង។\n- 添加按钮。\n- 添加吗？\n- Add a button.",
		);
	});

	it("never cuts a title through the middle of an emoji", () => {
		expect(titleFrom(`${"a".repeat(76)}😀${"b".repeat(20)}`)).toBe(`${"a".repeat(76)}...`);
	});
});

describe("context lines", () => {
	it("keeps the dot a command or path ends with", () => {
		expect(renderContext("command", { purpose: "stage everything.", command: "git add ." })).toBe(
			"To stage everything: `git add .`",
		);
		expect(renderContext("path", { path: ".", holds: "the app." })).toBe(". — the app");
	});

	it("stays one line when the rule was typed over several", () => {
		expect(renderContext("rule", { action: "use pnpm\n\nnever npm", strength: "required" })).toBe(
			"Use pnpm never npm (required).",
		);
	});

	it("reads an entry whose stored fields aren't text", async () => {
		const { createEntry, listEntries } = await import("@/features/prompts/lib/context-store");
		const payload = { action: 5, strength: null, reason: "kept" } as unknown as Record<string, string>;

		await createEntry({
			scope: "global",
			scopeKey: "",
			type: "rule",
			category: "Coding Rules",
			payload,
			appliesTo: [],
			pack: "",
			isActive: true,
			sortOrder: 0,
		});

		const [entry] = await listEntries("");
		expect(entry.payload).toEqual({ reason: "kept" });
		expect(renderContext(entry.type, entry.payload)).toBe("");
	});
});
