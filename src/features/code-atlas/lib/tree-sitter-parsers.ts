import type { Parser } from "@vscode/tree-sitter-wasm";
import csharpUrl from "@vscode/tree-sitter-wasm/wasm/tree-sitter-c-sharp.wasm?url";
import pythonUrl from "@vscode/tree-sitter-wasm/wasm/tree-sitter-python.wasm?url";
import runtimeUrl from "@vscode/tree-sitter-wasm/wasm/tree-sitter.wasm?url";

type TreeSitter = typeof import("@vscode/tree-sitter-wasm");

const loading = new Map<string, Promise<Parser>>();

/**
 * The package works out where it was loaded from by reading `document.currentScript`
 * the moment it is evaluated, and throws in a worker, which has no `document`. A
 * stand-in answering with the runtime's address exists only while it is imported.
 */
async function importTreeSitter(): Promise<TreeSitter> {
	const host = globalThis as { document?: unknown };
	const standIn = host.document === undefined;
	if (standIn) host.document = { currentScript: { src: new URL(runtimeUrl, globalThis.location.href).href } };
	try {
		const module = await import("@vscode/tree-sitter-wasm");
		await module.Parser.init({ locateFile: () => runtimeUrl });
		return module;
	} finally {
		if (standIn) delete host.document;
	}
}

let treeSitter: Promise<TreeSitter> | null = null;

/** One parser per grammar, loaded the first time a project in that language is scanned. */
function load(grammarUrl: string) {
	const known = loading.get(grammarUrl);
	if (known) return known;
	const parser = (async () => {
		treeSitter ??= importTreeSitter();
		const { Language, Parser } = await treeSitter;
		const grammar = new Uint8Array(await (await fetch(grammarUrl)).arrayBuffer());
		const created = new Parser();
		created.setLanguage(await Language.load(grammar));
		return created;
	})();
	loading.set(grammarUrl, parser);
	return parser;
}

/** The runtime is about 0.2 MB, the C# grammar about 5 MB and the Python grammar under 0.5 MB; none is fetched for a TypeScript scan. */
export const loadCSharpParser = () => load(csharpUrl);
export const loadPythonParser = () => load(pythonUrl);
