import type { WorkerReply } from "./analysis-worker";
import type { AnalysisInput, AnalysisOutput } from "./analyze-typescript";

const cancelled = () => new DOMException("The scan was cancelled.", "AbortError");

let idle: Worker | null = null;

/** A worker that finished its last scan keeps what it parsed, so the next scan parses only changed files. A second scan at the same time gets a fresh one. */
function takeWorker() {
	const worker = idle ?? new Worker(new URL("./analysis-worker.ts", import.meta.url), { type: "module" });
	idle = null;
	return worker;
}

function keepOrRetire(worker: Worker) {
	if (idle) worker.terminate();
	else idle = worker;
}

/**
 * Analyzes each project in a worker, so the window keeps painting while
 * TypeScript parses. Aborting stops the worker at once.
 */
export function analyzeProjects(inputs: AnalysisInput[], signal?: AbortSignal): Promise<AnalysisOutput[]> {
	return new Promise((resolve, reject) => {
		if (typeof Worker === "undefined") return reject(new Error("Background workers aren't available here."));
		if (signal?.aborted) return reject(cancelled());

		const worker = takeWorker();
		const finish = (settle: () => void, reusable = false) => {
			signal?.removeEventListener("abort", onAbort);
			if (reusable) keepOrRetire(worker);
			else worker.terminate();
			settle();
		};
		const onAbort = () => finish(() => reject(cancelled()));

		signal?.addEventListener("abort", onAbort);
		worker.onmessage = (event: MessageEvent<WorkerReply>) =>
			finish(
				() => ("error" in event.data ? reject(new Error(event.data.error)) : resolve(event.data.outputs)),
				!("error" in event.data),
			);
		worker.onerror = (event) => finish(() => reject(new Error(event.message || "The analysis worker stopped.")));
		worker.postMessage(inputs);
	});
}
