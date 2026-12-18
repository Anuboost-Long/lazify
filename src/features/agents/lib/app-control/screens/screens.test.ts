import { describe, expect, it } from "vitest";

import { listScreens, resolveScreen } from "./screens";

describe("listScreens", () => {
	it("lists every screen with its params and tabs", () => {
		const all = listScreens();
		expect(all.find((s) => s.key === "workspaceProject")).toMatchObject({ params: ["projectPath"], tabs: [] });
		expect(all.find((s) => s.key === "settings")?.tabs).toContain("keyboard");
		expect(new Set(all.map((s) => s.key)).size).toBe(all.length);
	});

	it("returns copies callers cannot use to change the catalog", () => {
		listScreens()[0].tabs.push("x");
		listScreens()
			.find((s) => s.key === "settings")
			?.tabs.push("x");
		expect(listScreens().find((s) => s.key === "settings")?.tabs).not.toContain("x");
	});
});

describe("resolveScreen", () => {
	it("resolves by key and by pattern", () => {
		expect(resolveScreen({ route: "agents" })).toEqual({ ok: true, key: "agents", path: "/agents" });
		expect(resolveScreen({ route: "/tools/api-studio" })).toMatchObject({ ok: true, key: "toolsApiStudio" });
		expect(resolveScreen({ route: "/settings/" })).toMatchObject({ ok: true, path: "/settings" });
	});

	it("encodes params", () => {
		expect(resolveScreen({ route: "workspaceProject", params: { projectPath: "/a b/c" } })).toEqual({
			ok: true,
			key: "workspaceProject",
			path: "/workspace/project/%2Fa%20b%2Fc",
		});
	});

	it("resolves a concrete path and decodes its params", () => {
		expect(resolveScreen({ route: "/workspace/project/%2Fa%20b" })).toMatchObject({
			ok: true,
			path: "/workspace/project/%2Fa%20b",
		});
		expect(resolveScreen({ route: "/templates/t%201/edit" })).toMatchObject({ key: "templateEdit" });
	});

	it("resolves a pattern with explicit params", () => {
		expect(resolveScreen({ route: "/legal/:doc", params: { doc: "privacy" } })).toMatchObject({
			path: "/legal/privacy",
		});
	});

	it("resolves a known tab case-insensitively", () => {
		expect(resolveScreen({ route: "settings", tab: " Keyboard " })).toEqual({
			ok: true,
			key: "settings",
			path: "/settings",
			tab: "keyboard",
		});
	});

	it("rejects unknown screens and lists valid ones", () => {
		const result = resolveScreen({ route: "nope" });
		expect(result).toMatchObject({ ok: false, error: "unknown_screen" });
		expect(!result.ok && result.valid).toContain("settings");
	});

	it("rejects unknown tabs and lists valid ones", () => {
		const result = resolveScreen({ route: "settings", tab: "nope" });
		expect(result).toMatchObject({ ok: false, error: "unknown_tab" });
		expect(!result.ok && result.valid).toContain("about");
		expect(resolveScreen({ route: "home", tab: "x" })).toMatchObject({ ok: false, error: "unknown_tab", valid: [] });
	});

	it("rejects missing, unexpected and malformed params", () => {
		expect(resolveScreen({ route: "legal" })).toMatchObject({ ok: false, error: "missing_param", valid: ["doc"] });
		expect(resolveScreen({ route: "legal", params: { doc: "" } })).toMatchObject({ error: "missing_param" });
		expect(resolveScreen({ route: "home", params: { x: "1" } })).toMatchObject({ ok: false, error: "unknown_param" });
		expect(resolveScreen({ route: "/legal/%E0%A4%A" })).toMatchObject({ ok: false, error: "bad_param" });
	});
});
