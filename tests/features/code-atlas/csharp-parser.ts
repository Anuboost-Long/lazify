import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import type { Parser as ParserType } from "@vscode/tree-sitter-wasm";

const require = createRequire(import.meta.url);

const cache = new Map<string, Promise<ParserType>>();

/** The same grammar the app loads, read from node_modules instead of fetched, for tests. */
function parserFor(grammar: string): Promise<ParserType> {
	const known = cache.get(grammar);
	if (known) return known;
	const created = (async () => {
		const dir = join(dirname(require.resolve("@vscode/tree-sitter-wasm/package.json")), "wasm");
		const { Parser, Language } = require(join(dir, "tree-sitter.js")) as typeof import("@vscode/tree-sitter-wasm");
		await Parser.init({ locateFile: (file: string) => join(dir, file) });
		const parser = new Parser();
		parser.setLanguage(await Language.load(readFileSync(join(dir, `${grammar}.wasm`))));
		return parser;
	})();
	cache.set(grammar, created);
	return created;
}

export const csharpParser = () => parserFor("tree-sitter-c-sharp");
export const pythonParser = () => parserFor("tree-sitter-python");
