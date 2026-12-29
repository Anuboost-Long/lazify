import { useCallback, useEffect, useRef, useState } from "react";

import { errorMessage } from "@/platform/error-message";

import type { SavedRouteScan } from "../types";

export function useRouteScan(projectPath: string) {
	const [saved, setSaved] = useState<SavedRouteScan | null>(null);
	const [loading, setLoading] = useState(false);
	const [scanningPaths, setScanningPaths] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);
	const openProjectPath = useRef(projectPath);
	const scanned = useRef(false);

	useEffect(() => {
		openProjectPath.current = projectPath;
		setSaved(null);
		setError(null);
		setLoading(false);
		scanned.current = false;

		if (!projectPath) return;

		setLoading(true);
		void globalThis.lazify
			.readProjectRoutes(projectPath)
			.then((stored) => {
				if (openProjectPath.current === projectPath && !scanned.current) setSaved(stored);
			})
			.catch(() => undefined)
			.finally(() => {
				if (openProjectPath.current === projectPath) setLoading(false);
			});
	}, [projectPath]);

	const scan = useCallback(async () => {
		if (!projectPath) return;

		setScanningPaths((current) => [...current, projectPath]);
		setError(null);

		try {
			const found = await globalThis.lazify.scanProjectRoutes(projectPath);
			if (openProjectPath.current === projectPath) {
				scanned.current = true;
				setSaved(found);
			}
		} catch (cause) {
			if (openProjectPath.current === projectPath) {
				setSaved(null);
				setError(errorMessage(cause));
			}
		} finally {
			setScanningPaths((current) => current.filter((path) => path !== projectPath));
		}
	}, [projectPath]);

	return { saved, loading, scanning: scanningPaths.includes(projectPath), error, scan };
}
