import path from "@/shared/lib/path";

import type { TsApi } from "./ts-facts";

const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];
const PLATFORMS = ["", ".native", ".ios", ".android", ".web"];

interface PathRule {
	prefix: string;
	suffix: string;
	hasStar: boolean;
	targets: string[];
}

export interface Resolver {
	/** The project file `specifier` points at, or null for a package or anything not found. */
	resolve: (fromFile: string, specifier: string) => string | null;
}

/** `compilerOptions.paths` and `baseUrl` of the project's tsconfig, with its `extends` followed when that file was read too. */
function aliasRules(
	ts: TsApi,
	configs: Map<string, string>,
	configPath: string,
	seen = new Set<string>(),
): { rules: PathRule[]; baseDir: string | null } {
	const text = configs.get(configPath);
	if (text === undefined || seen.has(configPath)) return { rules: [], baseDir: null };
	seen.add(configPath);

	const parsed = ts.parseConfigFileTextToJson(configPath, text).config as
		{ extends?: string; compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> } } | undefined;
	const configDir = path.dirname(configPath);
	const own = parsed?.compilerOptions;
	const parent = parsed?.extends?.startsWith(".") ? parsed.extends : null;
	const parentPath = parent && path.join(configDir, parent.endsWith(".json") ? parent : `${parent}.json`);
	const inherited = parentPath ? aliasRules(ts, configs, parentPath, seen) : { rules: [], baseDir: null };

	const baseDir = own?.baseUrl ? path.join(configDir, own.baseUrl) : inherited.baseDir;
	if (!own?.paths) return { rules: inherited.rules, baseDir };

	const pathsBase = baseDir ?? configDir;
	const rules = Object.entries(own.paths).map(([pattern, targets]): PathRule => {
		const star = pattern.indexOf("*");
		return {
			prefix: star === -1 ? pattern : pattern.slice(0, star),
			suffix: star === -1 ? "" : pattern.slice(star + 1),
			hasStar: star !== -1,
			targets: targets.map((target) => path.join(pathsBase, target)),
		};
	});
	return { rules, baseDir };
}

/** Resolves imports between the files of one project the way its own tsconfig does, and never by guessing. */
export function projectResolver(
	ts: TsApi,
	files: string[],
	configs: Map<string, string>,
	projectDir: string,
): Resolver {
	const known = new Set(files);
	const configPath = [path.join(projectDir, "tsconfig.json"), path.join(projectDir, "jsconfig.json")].find(
		(candidate) => configs.has(candidate),
	);
	const { rules, baseDir } = configPath ? aliasRules(ts, configs, configPath) : { rules: [], baseDir: null };

	const fileAt = (base: string): string | null => {
		const normal = path.normalize(base);
		for (const platform of PLATFORMS)
			for (const extension of EXTENSIONS) {
				if (known.has(`${normal}${platform}${extension}`)) return `${normal}${platform}${extension}`;
				if (known.has(`${normal}/index${platform}${extension}`)) return `${normal}/index${platform}${extension}`;
			}
		if (known.has(normal)) return normal;
		// `./thing.js` written for a `thing.ts` source, as ESM TypeScript projects do.
		const stripped = normal.replace(/\.[mc]?js$/, "");
		return stripped === normal ? null : fileAt(stripped);
	};

	const viaAlias = (specifier: string) => {
		for (const rule of rules) {
			const matches = rule.hasStar
				? specifier.startsWith(rule.prefix) &&
					specifier.endsWith(rule.suffix) &&
					specifier.length >= rule.prefix.length + rule.suffix.length
				: specifier === rule.prefix;
			if (!matches) continue;
			const star = specifier.slice(rule.prefix.length, specifier.length - rule.suffix.length);
			for (const target of rule.targets) {
				const found = fileAt(target.replace("*", star));
				if (found) return found;
			}
		}
		return baseDir ? fileAt(path.join(baseDir, specifier)) : null;
	};

	return {
		resolve: (fromFile, specifier) =>
			specifier.startsWith(".") ? fileAt(path.join(path.dirname(fromFile), specifier)) : viaAlias(specifier),
	};
}
