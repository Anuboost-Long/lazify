import { describe, expect, it } from "vitest";

import {
	isSmallFile,
	presentCategories,
	structureFromText,
	withoutComments,
} from "@/features/code-atlas/lib/file-structure";

const PANEL = `import React, { useEffect, useState } from "react";
import { useAgentMonitor } from "@/hooks/useAgentMonitor";
import { Panel } from "./Panel";
import "./panel.css";

const REFRESH_MS = 5000;

interface Props { id: string }
type Mode = "live" | "paused";

// const [hidden, setHidden] = useState(false);
/* useEffect(() => {}, []); */

function format(value: number) {
  return value.toFixed(1);
}

export const AgentMonitorPanel = ({ id }: Props) => {
  const [mode, setMode] = useState<Mode>("live");
  const [rows, setRows] = useState([]);
  const monitor = useAgentMonitor(id);
  const again = useAgentMonitor(id);
  useEffect(() => { monitor.start(); }, []);
  return <Panel />;
};

export default AgentMonitorPanel;
export { format as formatValue };
`;

describe("structureFromText", () => {
	const { categories } = structureFromText("src/AgentMonitorPanel.tsx", PANEL);
	const names = (id: keyof typeof categories) => categories[id].map((item) => item.name);

	it("lists imports with the line they're on, and whether they're the project's or a package's", () => {
		expect(categories.imports).toEqual([
			{ name: "react", line: 1, detail: "package" },
			{ name: "@/hooks/useAgentMonitor", line: 2, detail: "project" },
			{ name: "./Panel", line: 3, detail: "project" },
			{ name: "./panel.css", line: 4, detail: "project" },
		]);
	});

	it("finds types, constants, state, effects, hooks, functions and components", () => {
		expect(names("types")).toEqual(["Props", "Mode"]);
		expect(names("constants")).toEqual(["REFRESH_MS"]);
		expect(names("state")).toEqual(["mode", "rows"]);
		expect(categories.effects).toHaveLength(1);
		expect(categories.hooks.map((hook) => [hook.name, hook.detail])).toEqual([["useAgentMonitor", "2"]]);
		expect(names("functions")).toEqual(["format"]);
		expect(names("components")).toEqual(["AgentMonitorPanel"]);
	});

	it("lists what the file exports, including a default and a renamed export", () => {
		expect(names("exports")).toEqual(["AgentMonitorPanel", "AgentMonitorPanel", "formatValue"]);
	});

	it("never counts a hook or effect that is commented out", () => {
		expect(withoutComments("// useEffect(() => {})\nuseEffect(() => {})").split("\n")[0].trim()).toBe("");
		expect(categories.effects.map((effect) => effect.line)).not.toContain(11);
		expect(names("state")).not.toContain("hidden");
	});

	it("treats a hook the file defines as a function, not a hook it uses", () => {
		const own = structureFromText(
			"src/useThing.ts",
			"export function useThing() {\n  return useOther();\n}\n",
		).categories;
		expect(own.functions.map((item) => item.name)).toEqual(["useThing"]);
		expect(own.hooks.map((item) => item.name)).toEqual(["useOther"]);
	});

	it("only calls a capitalised function a component in a JSX file", () => {
		const plain = structureFromText("src/Model.ts", "export function Model() {}\n").categories;
		expect(plain.functions.map((item) => item.name)).toEqual(["Model"]);
		expect(plain.components).toEqual([]);
	});
});

describe("blueprint helpers", () => {
	it("lists only the categories a file has", () => {
		expect(presentCategories(structureFromText("a.ts", "export const LIMIT = 1;\nimport x from 'y';\n"))).toEqual([
			"imports",
			"constants",
			"exports",
		]);
	});

	it("opens a short or near-empty file on its code instead", () => {
		const tiny = structureFromText("a.ts", "export const LIMIT = 1;\n");
		expect(isSmallFile(1, tiny)).toBe(true);
		expect(isSmallFile(200, tiny)).toBe(true);
		const rich = structureFromText("src/AgentMonitorPanel.tsx", PANEL);
		expect(isSmallFile(542, rich)).toBe(false);
	});
});
