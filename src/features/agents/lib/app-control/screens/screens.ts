import { codeAtlasEnabled } from "@/shared/lib/features";

interface Screen {
	key: string;
	pattern: string;
	tabs: readonly string[];
}

export interface ScreenInfo {
	key: string;
	pattern: string;
	params: string[];
	tabs: string[];
}

export type ScreenError = "unknown_screen" | "unknown_tab" | "missing_param" | "unknown_param" | "bad_param";

export type ScreenResult =
	| { ok: true; key: string; path: string; tab?: string }
	| { ok: false; error: ScreenError; message: string; valid: string[] };

export interface ScreenTarget {
	route: string;
	tab?: string;
	params?: Readonly<Record<string, string>>;
}

const settingsTabs = [
	"appearance",
	"behavior",
	"accounts",
	"assistant",
	"keyboard",
	"formatting",
	"extensions",
	"language",
	"browser",
	"about",
];

const allScreens: readonly Screen[] = [
	{ key: "home", pattern: "/home", tabs: [] },
	{ key: "initProject", pattern: "/init-project", tabs: [] },
	{ key: "initProjectSetup", pattern: "/init-project/setup", tabs: [] },
	{ key: "initProjectProgress", pattern: "/init-project/progress", tabs: [] },
	{ key: "workspace", pattern: "/workspace", tabs: [] },
	{ key: "workspaceProject", pattern: "/workspace/project/:projectPath", tabs: [] },
	{ key: "atlas", pattern: "/atlas", tabs: [] },
	{ key: "agents", pattern: "/agents", tabs: [] },
	{ key: "browser", pattern: "/browser", tabs: [] },
	{ key: "templates", pattern: "/templates", tabs: [] },
	{ key: "templateImport", pattern: "/templates/import", tabs: [] },
	{ key: "templateEdit", pattern: "/templates/:templateId/edit", tabs: [] },
	{ key: "settings", pattern: "/settings", tabs: settingsTabs },
	{ key: "environment", pattern: "/environment", tabs: [] },
	{ key: "tools", pattern: "/tools", tabs: [] },
	{ key: "toolsPromptBuilder", pattern: "/tools/prompt-builder", tabs: [] },
	{ key: "toolsApiStudio", pattern: "/tools/api-studio", tabs: [] },
	{ key: "toolsDmgCompiler", pattern: "/tools/dmg-compiler", tabs: [] },
	{ key: "toolsCodeAtlas", pattern: "/tools/code-atlas", tabs: [] },
	{ key: "toolsEnvironment", pattern: "/tools/environment", tabs: [] },
	{ key: "dmgCompiler", pattern: "/dmg-compiler", tabs: [] },
	{ key: "legal", pattern: "/legal/:doc", tabs: [] },
];

const screens = allScreens.filter(({ key }) => codeAtlasEnabled || (key !== "atlas" && key !== "toolsCodeAtlas"));

function paramsOf(pattern: string) {
	return pattern
		.split("/")
		.filter((part) => part.startsWith(":"))
		.map((part) => part.slice(1));
}

function toInfo({ key, pattern, tabs }: Screen): ScreenInfo {
	return { key, pattern, params: paramsOf(pattern), tabs: [...tabs] };
}

export function listScreens(): ScreenInfo[] {
	return screens.map(toInfo);
}

function fail(error: ScreenError, message: string, valid: string[] = []): ScreenResult {
	return { ok: false, error, message, valid };
}

function safeDecode(value: string) {
	try {
		return decodeURIComponent(value);
	} catch {
		return undefined;
	}
}

function matchPath(screen: Screen, path: string): Record<string, string> | undefined | null {
	const want = screen.pattern.split("/");
	const have = path.split("/");
	if (want.length !== have.length) return null;
	const found: Record<string, string> = {};
	for (const [index, part] of want.entries()) {
		if (!part.startsWith(":")) {
			if (part !== have[index]) return null;
			continue;
		}
		const value = have[index] ? safeDecode(have[index]) : undefined;
		if (value === undefined) return undefined;
		found[part.slice(1)] = value;
	}
	return found;
}

function findScreen(route: string) {
	const wanted = route.trim();
	const byKey = screens.find((screen) => screen.key === wanted);
	if (byKey) return { screen: byKey, fromPath: {} as Record<string, string> };
	const path = wanted.length > 1 ? wanted.replace(/\/+$/, "") : wanted;
	const byPattern = screens.find((screen) => screen.pattern === path);
	if (byPattern) return { screen: byPattern, fromPath: {} as Record<string, string> };
	for (const screen of screens) {
		const found = matchPath(screen, path);
		if (found) return { screen, fromPath: found };
		if (found === undefined) return { screen, fromPath: undefined };
	}
	return undefined;
}

function buildPath(pattern: string, values: Readonly<Record<string, string>>) {
	return pattern
		.split("/")
		.map((part) => (part.startsWith(":") ? encodeURIComponent(values[part.slice(1)]) : part))
		.join("/");
}

export function resolveScreen({ route, tab, params = {} }: ScreenTarget): ScreenResult {
	const validRoutes = screens.map((screen) => screen.key);
	const found = findScreen(route);
	if (!found) return fail("unknown_screen", `No screen "${route}".`, validRoutes);
	const { screen, fromPath } = found;
	if (!fromPath) return fail("bad_param", `"${route}" has a malformed encoded value.`);

	const names = paramsOf(screen.pattern);
	const stray = Object.keys(params).filter((name) => !names.includes(name));
	if (stray.length) return fail("unknown_param", `"${screen.key}" has no ${stray.join(", ")}.`, names);

	const values = { ...fromPath, ...params };
	const missing = names.filter((name) => !values[name]);
	if (missing.length) return fail("missing_param", `"${screen.key}" needs ${missing.join(", ")}.`, names);

	if (tab === undefined) return { ok: true, key: screen.key, path: buildPath(screen.pattern, values) };
	const wantedTab = tab.trim().toLowerCase();
	if (!screen.tabs.includes(wantedTab)) {
		const message = screen.tabs.length ? `"${screen.key}" has no tab "${tab}".` : `"${screen.key}" has no tabs.`;
		return fail("unknown_tab", message, [...screen.tabs]);
	}
	return { ok: true, key: screen.key, path: buildPath(screen.pattern, values), tab: wantedTab };
}
