import type { AnalysisInput, AnalysisOutput } from "./analyze-typescript";
import { FactsCache } from "./facts-cache";

export type WorkerReply = { outputs: AnalysisOutput[] } | { error: string };

/** Each language's analyzer is loaded when a project needs it, so a TypeScript scan never pays for the C# grammar, or the reverse. */
const cache = new FactsCache();

async function analyze(plain: AnalysisInput): Promise<AnalysisOutput> {
	const input = { ...plain, cache };
	if (input.project.language === "C#") {
		const [{ loadCSharpParser }, { analyzeCSharp }] = await Promise.all([
			import("./tree-sitter-parsers"),
			import("./analyze-csharp"),
		]);
		return analyzeCSharp(await loadCSharpParser(), input);
	}
	if (input.project.language === "Python") {
		const [{ loadPythonParser }, { analyzePython }] = await Promise.all([
			import("./tree-sitter-parsers"),
			import("./analyze-python"),
		]);
		return analyzePython(await loadPythonParser(), input);
	}
	const [ts, { analyzeTypeScript }] = await Promise.all([import("typescript"), import("./analyze-typescript")]);
	return analyzeTypeScript(ts, input);
}

self.onmessage = async (event: MessageEvent<AnalysisInput[]>) => {
	try {
		const outputs = await Promise.all(event.data.map(analyze));
		cache.endRun();
		const reply: WorkerReply = { outputs };
		self.postMessage(reply);
	} catch (error) {
		const reply: WorkerReply = { error: error instanceof Error ? error.message : String(error) };
		self.postMessage(reply);
	}
};
