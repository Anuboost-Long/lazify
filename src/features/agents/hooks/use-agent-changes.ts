import { atom, useAtom } from "jotai";
import { useCallback, useEffect, useState } from "react";

import type { AgentFileChange } from "@/shared/types/lazify";

const POLL_MS = 4000;

function signature(change: AgentFileChange) {
	return `${change.statusLabel}:${change.additions}:${change.deletions}`;
}

const baselineAtom = atom<Record<string, { capturedAt: number; files: Record<string, string> }>>({});

export function useAgentChanges(projectPath: string, isOpen: boolean) {
	const [baselines, setBaselines] = useAtom(baselineAtom);
	const [changes, setChanges] = useState<{ projectPath: string; files: AgentFileChange[] }>({
		projectPath: "",
		files: [],
	});
	const [loading, setLoading] = useState(false);

	const baseline = projectPath ? baselines[projectPath] : undefined;

	const captureBaseline = useCallback(
		async (path: string) => {
			const current = await globalThis.lazify.getWorkingChanges(path);

			setBaselines((previous) => ({
				...previous,
				[path]: {
					capturedAt: Date.now(),
					files: Object.fromEntries(current.map((change) => [change.path, signature(change)])),
				},
			}));

			return current;
		},
		[setBaselines],
	);

	const refresh = useCallback(async () => {
		if (!projectPath) {
			setChanges({ projectPath, files: [] });
			return;
		}

		setLoading(true);
		try {
			const files = await globalThis.lazify.getWorkingChanges(projectPath);
			setChanges({ projectPath, files });
		} catch {
			// The last list that could be read stays; the next refresh tries again.
		} finally {
			setLoading(false);
		}
	}, [projectPath]);

	const resetBaseline = useCallback(async () => {
		if (!projectPath) return;

		const files = await captureBaseline(projectPath).catch(() => null);
		if (files) setChanges({ projectPath, files });
	}, [captureBaseline, projectPath]);

	useEffect(() => {
		if (!projectPath || baselines[projectPath]) return;

		captureBaseline(projectPath).catch(() => undefined);
	}, [baselines, captureBaseline, projectPath]);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	useEffect(() => {
		if (!isOpen || !projectPath) return;

		const timer = window.setInterval(() => void refresh(), POLL_MS);

		return () => window.clearInterval(timer);
	}, [isOpen, projectPath, refresh]);

	// An answer for the project shown before can still arrive after switching.
	const files = changes.projectPath === projectPath ? changes.files : [];
	const sessionChanges = files.filter((change) => baseline?.files[change.path] !== signature(change));

	return {
		sessionChanges,
		loading,
		startedAt: baseline?.capturedAt ?? null,
		refresh,
		resetBaseline,
	};
}
