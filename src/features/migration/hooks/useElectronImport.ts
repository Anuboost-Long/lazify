import { useSetAtom } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";

import { errorMessage } from "@/platform/error-message";
import { grantedFolderPaths } from "@/platform/folders";
import { syncedWorkspaceProjectsAtom } from "@/shared/hooks/lazify-store/atoms";
import { readStoredWorkspaceProjects } from "@/shared/hooks/lazify-store/storage";
import { AlreadySyncedError, useWorkspaceProjects } from "@/shared/hooks/lazify-store/use-workspace-projects";
import {
	offerElectronImport,
	runElectronImport,
	type ElectronImportResult,
	type ImportOffer,
} from "@/shared/lib/migration/electron-import";

export type ImportState =
	| { kind: "checking" }
	| { kind: "none" }
	| { kind: "offer"; offer: ImportOffer }
	| { kind: "importing"; offer: ImportOffer }
	| { kind: "done"; result: ElectronImportResult; folderError?: string }
	| { kind: "error"; offer: ImportOffer | null; message: string };

/** Outlives the page, so leaving and coming back follows the import instead of offering a second one. */
let running: { offer: ImportOffer; result: Promise<ElectronImportResult> } | null = null;

const isInside = (folders: string[], path: string) =>
	folders.some((folder) => path === folder || path.startsWith(`${folder}/`));

export function useElectronImport() {
	const [state, setState] = useState<ImportState>({ kind: "checking" });
	const [granted, setGranted] = useState<string[]>([]);
	const { syncWorkspaceProject } = useWorkspaceProjects();
	const setSyncedWorkspaceProjects = useSetAtom(syncedWorkspaceProjectsAtom);

	const mounted = useRef(true);
	const choosing = useRef(false);

	const refreshGranted = useCallback(async () => {
		const paths = await grantedFolderPaths().catch(() => null);
		if (paths && mounted.current) setGranted(paths);

		return paths ?? [];
	}, []);

	const check = useCallback(async () => {
		setState({ kind: "checking" });
		try {
			const offer = await offerElectronImport();
			if (mounted.current) setState(offer ? { kind: "offer", offer } : { kind: "none" });
		} catch (error) {
			if (mounted.current) setState({ kind: "error", offer: null, message: errorMessage(error) });
		}
	}, []);

	const follow = useCallback(async ({ offer, result }: NonNullable<typeof running>) => {
		setState({ kind: "importing", offer });
		try {
			const imported = await result;
			if (mounted.current) setState({ kind: "done", result: imported });
			return imported;
		} catch (error) {
			if (mounted.current) setState({ kind: "error", offer, message: errorMessage(error) });
			return null;
		}
	}, []);

	useEffect(() => {
		mounted.current = true;
		void (running ? follow(running) : check());
		void refreshGranted();

		return () => {
			mounted.current = false;
		};
	}, [check, follow, refreshGranted]);

	const startImport = useCallback(async () => {
		if (running || (state.kind !== "offer" && state.kind !== "error")) return;
		if (!state.offer) return check();

		running = {
			offer: state.offer,
			result: runElectronImport(localStorage).finally(() => {
				running = null;
			}),
		};
		const result = await follow(running);
		if (!result) return;

		const listed = readStoredWorkspaceProjects();
		setSyncedWorkspaceProjects(listed);
		const reachable = await refreshGranted();
		await Promise.all(
			result.projects
				.filter(({ path, exists }) => exists && isInside(reachable, path))
				// Syncing one already listed would move it to the top and drop its Node version.
				.filter(({ path }) => !listed.some((project) => project.projectPath === path))
				.map(({ path }) => syncWorkspaceProject(path).catch(() => undefined)),
		);
	}, [state, check, follow, refreshGranted, setSyncedWorkspaceProjects, syncWorkspaceProject]);

	const chooseProjectFolders = useCallback(async () => {
		if (choosing.current) return;

		choosing.current = true;
		let folderError = "";
		try {
			await syncWorkspaceProject();
		} catch (error) {
			if (!(error instanceof AlreadySyncedError)) folderError = errorMessage(error);
		} finally {
			choosing.current = false;
		}
		if (mounted.current) setState((current) => (current.kind === "done" ? { ...current, folderError } : current));
		await refreshGranted();
	}, [refreshGranted, syncWorkspaceProject]);

	return { state, granted, startImport, chooseProjectFolders };
}
