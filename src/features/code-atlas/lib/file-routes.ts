export type FileRouter = "next-app" | "next-pages" | "expo-router";

export interface FileRoute {
	kind: "screen" | "endpoint";
	/** `/rentals/[id]`: groups dropped, dynamic segments kept. */
	route: string;
}

const EXTENSION = /\.(?:[cm]?[jt]sx?)$/;
const PLATFORM_SUFFIX = /\.(?:web|ios|android|native)$/;
const NOT_A_ROUTE = /\.(?:test|spec|stories)$|(?:^|\/)__tests__\//;

const ROOTS: Record<FileRouter, string[]> = {
	"next-app": ["src/app/", "app/"],
	"next-pages": ["src/pages/", "pages/"],
	"expo-router": ["src/app/", "app/"],
};

const isGroup = (segment: string) => /^\(.+\)$/.test(segment) && !segment.startsWith("(.");

function routeOf(segments: string[]) {
	return `/${segments.filter((segment) => !isGroup(segment)).join("/")}`;
}

/** Which router a project uses, from the folders it has and the packages it depends on. */
export function routersOf(files: string[], packageJson: string): FileRouter[] {
	const has = (root: string) => files.some((file) => file.startsWith(root));
	const routers: FileRouter[] = [];
	if (packageJson.includes('"expo-router"') && (has("app/") || has("src/app/"))) routers.push("expo-router");
	else if (packageJson.includes('"next"')) {
		if (has("app/") || has("src/app/")) routers.push("next-app");
		if (has("pages/") || has("src/pages/")) routers.push("next-pages");
	}
	return routers;
}

type RouteRule = (folders: string[], name: string) => FileRoute | null;

const RULES: Record<FileRouter, RouteRule> = {
	"next-app": (folders, name) => {
		if (name === "page") return { kind: "screen", route: routeOf(folders) };
		if (name === "route") return { kind: "endpoint", route: routeOf(folders) };
		return null;
	},
	"next-pages": (folders, name) => {
		if (name.startsWith("_")) return null;
		const route = routeOf(name === "index" ? folders : [...folders, name]);
		return { kind: folders[0] === "api" ? "endpoint" : "screen", route };
	},
	"expo-router": (folders, name) => {
		const base = name.replace(PLATFORM_SUFFIX, "");
		if (base.startsWith("_") || base.includes("+")) return null;
		return { kind: "screen", route: routeOf(base === "index" ? folders : [...folders, base]) };
	},
};

/** `@slot` folders are parallel routes and `(.)x` intercepts another route: neither is a screen of its own. */
const isSpecialFolder = (segment: string) => segment.startsWith("@") || segment.startsWith("(.");

/**
 * What a source file is to its router, by convention alone. `file` is relative to
 * the project folder. Layouts, special files and anything outside the router's
 * folder are `null`.
 */
export function fileRoute(router: FileRouter, file: string): FileRoute | null {
	const root = ROOTS[router].find((candidate) => file.startsWith(candidate));
	if (!root || !EXTENSION.test(file)) return null;

	const inside = file.slice(root.length).replace(EXTENSION, "");
	if (NOT_A_ROUTE.test(inside)) return null;
	const folders = inside.split("/");
	const name = folders.pop() ?? "";
	return folders.some(isSpecialFolder) ? null : RULES[router](folders, name);
}

/** `page.web.tsx` and `page.tsx` are one screen: the plain file wins, then the first by name. */
export function preferredVariant(files: string[]) {
	return [...files].sort(
		(a, b) =>
			Number(PLATFORM_SUFFIX.test(a.replace(EXTENSION, ""))) - Number(PLATFORM_SUFFIX.test(b.replace(EXTENSION, ""))) ||
			a.localeCompare(b),
	)[0];
}
