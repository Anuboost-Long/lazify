import { useCallback, useEffect, useState } from "react";

import { watchFolder } from "@/platform/folders";

import type { AtlasGraph } from "../lib/atlas-graph";
import { sampleProject } from "../lib/sample-project";
import { loadSnapshot } from "../lib/scan-cache";
import { cachedScan, isSourceChange, scanProject } from "../lib/scan-project";

const STORAGE_KEY = "lazify-code-atlas-source";
/** Edits come in bursts (a save, a formatter, a branch switch); the map refreshes once they stop. */
const WATCH_SETTLE_MS = 1500;
/** What the stored choice says when the sample city is showing. */
export const SAMPLE = "sample";

export type AtlasSourceState =
	| { status: "scanning"; read: number; total: number }
	/** `refreshing` while the files are being read again behind a map that is already showing. */
	| { status: "ready"; graph: AtlasGraph; warnings: string[]; externalImports: number; refreshing?: boolean }
	| { status: "failed"; error: string };

function storedSource(projectPaths: string[], fallback: string | null) {
	const stored = globalThis.localStorage.getItem(STORAGE_KEY);
	if (stored === SAMPLE || (stored && projectPaths.includes(stored))) return stored;
	return fallback && projectPaths.includes(fallback) ? fallback : SAMPLE;
}

const SAMPLE_STATE: AtlasSourceState = { status: "ready", graph: sampleProject, warnings: [], externalImports: 0 };

function readyState(root: string): AtlasSourceState | null {
	const scan = cachedScan(root);
	return scan ? { status: "ready", ...scan } : null;
}

/**
 * Which project the atlas shows (a synced project's path, or the sample city),
 * remembered between visits, and that project's graph once it's been scanned.
 */
export function useAtlasSource(projects: { projectPath: string; projectName: string }[], fallback: string | null) {
	const [source, setSource] = useState(() =>
		storedSource(
			projects.map((project) => project.projectPath),
			fallback,
		),
	);
	const [state, setState] = useState<AtlasSourceState>(() =>
		source === SAMPLE ? SAMPLE_STATE : (readyState(source) ?? { status: "scanning", read: 0, total: 0 }),
	);
	const [attempt, setAttempt] = useState(0);

	const choose = useCallback((next: string) => {
		globalThis.localStorage.setItem(STORAGE_KEY, next);
		setSource(next);
		setState(next === SAMPLE ? SAMPLE_STATE : (readyState(next) ?? { status: "scanning", read: 0, total: 0 }));
	}, []);

	const name = projects.find((project) => project.projectPath === source)?.projectName ?? source;

	useEffect(() => {
		if (source === SAMPLE) return;
		if (attempt === 0 && cachedScan(source)) return;
		const controller = new AbortController();
		let finished = false;
		// A map already on screen stays there while the files are read again; so does the last saved scan, if there is one.
		setState((current) =>
			current.status === "ready" ? { ...current, refreshing: true } : { status: "scanning", read: 0, total: 0 },
		);
		void loadSnapshot(source).then((saved) => {
			if (!saved || finished || controller.signal.aborted) return;
			setState((current) =>
				current.status === "ready" ? current : { status: "ready", ...saved.scan, refreshing: true },
			);
		});
		scanProject(
			source,
			name,
			(read, total) => {
				setState((current) => (current.status === "ready" ? current : { status: "scanning", read, total }));
			},
			controller.signal,
		).then(
			(scan) => {
				finished = true;
				setState({ status: "ready", ...scan });
			},
			(error: unknown) => {
				if (controller.signal.aborted) return;
				// Chain rejects with plain `{ code, message }` objects, not Error instances.
				const message = (error as { message?: unknown } | null)?.message;
				const reason = typeof message === "string" ? message : "";
				setState((current) =>
					current.status === "ready" ? { ...current, refreshing: false } : { status: "failed", error: reason },
				);
			},
		);
		return () => controller.abort();
	}, [source, name, attempt]);

	const ready = state.status === "ready";
	useEffect(() => {
		if (source === SAMPLE || !ready) return;
		let stop: (() => void) | undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let closed = false;
		watchFolder(source, (changed) => {
			if (!changed.some((file) => isSourceChange(source, file))) return;
			clearTimeout(timer);
			timer = setTimeout(() => setAttempt((count) => count + 1), WATCH_SETTLE_MS);
		}).then(
			(unwatch) => {
				if (closed) unwatch();
				else stop = unwatch;
			},
			() => undefined,
		);
		return () => {
			closed = true;
			clearTimeout(timer);
			stop?.();
		};
	}, [source, ready]);

	return { source, name, state, choose, rescan: () => setAttempt((count) => count + 1) };
}
