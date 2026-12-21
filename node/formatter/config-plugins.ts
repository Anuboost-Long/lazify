import { createRequire } from "node:module";

import prettier from "prettier";

/**
 * Prettier looks plugins named in a config up from the folder it is run in, and the
 * app runs the formatter from its own data folder, so a project's plugin was never
 * found and its files were formatted without it. Resolving the name from the config
 * file's own folder gives the plugin the project installed.
 */
export async function withResolvedPlugins(
	options: prettier.Options | null,
	filePath: string,
): Promise<prettier.Options | null> {
	if (!options?.plugins?.length) return options;

	const configFile = (await prettier.resolveConfigFile(filePath)) ?? filePath;
	const resolveFromConfig = createRequire(configFile);

	return {
		...options,
		plugins: options.plugins.map((plugin) => {
			if (typeof plugin !== "string") return plugin;
			try {
				return resolveFromConfig.resolve(plugin);
			} catch {
				return plugin;
			}
		}),
	};
}
