import { useCallback, useEffect, useRef, useState } from "react";

import { onAppDropped } from "@/platform/dmg";
import { errorMessage } from "@/platform/error-message";
import { rememberDmgBuild } from "@/shared/lib/dmg/last-build";

import { useDmgName } from "./use-dmg-name";

/**
 * The state behind one build: which app, what it will be called, where it goes.
 *
 * Local rather than global on purpose — a half-configured build is not something
 * to come back to from another page, and the only lasting product is a file on
 * disk that the page shows the path to.
 */

export type AppBundleInfo = Awaited<ReturnType<typeof globalThis.lazify.inspectAppBundle>>;
export type DmgResult = Awaited<ReturnType<typeof globalThis.lazify.compileDmg>>;
type DmgProgress = Parameters<Parameters<typeof globalThis.lazify.onDmgProgress>[0]>[0];

/**
 * An image the user picked, kept beside the thumbnail the page draws it with.
 *
 * The two travel together because they always change together, and because the
 * preview is the only thing that proves the file the build will read is the file
 * the user meant.
 */
export interface PickedImage {
	path: string;
	/** A PNG data URL, null for an image that could not be read, or undefined while it is being read. */
	previewUrl?: string | null;
}

interface BuildRun {
	app: AppBundleInfo;
	volumeName: string;
	outputPath: string;
	background: PickedImage | null;
	volumeIcon: PickedImage | null;
	finished: Promise<DmgResult>;
	result: DmgResult | null;
}

/** Outlives the page, so leaving mid-build neither hides the outcome nor allows a second build. */
let lastRun: BuildRun | null = null;

const isBuilding = () => lastRun !== null && !lastRun.result;

function startRun(choices: Omit<BuildRun, "finished" | "result">): BuildRun {
	const { app, volumeName, outputPath, background, volumeIcon } = choices;
	const compile = async (): Promise<DmgResult> => {
		try {
			return await globalThis.lazify.compileDmg(
				app.appPath,
				outputPath,
				volumeName,
				background?.path ?? null,
				volumeIcon?.path ?? null,
			);
		} catch (cause) {
			return { success: false, outputPath: "", sizeBytes: 0, message: errorMessage(cause), warning: null };
		}
	};
	const run: BuildRun = {
		...choices,
		result: null,
		finished: compile().then((result) => {
			run.result = result;

			try {
				if (result.success) rememberDmgBuild({ appName: app.name, builtAt: new Date().toISOString() });
			} catch {
				// Only the Tools page's "last built" line is lost; the image is there.
			}

			return result;
		}),
	};

	return run;
}

export function useDmgCompiler() {
	const [resumed] = useState(lastRun);
	const [app, setApp] = useState<AppBundleInfo | null>(resumed?.app ?? null);
	const [volumeName, setVolumeName] = useState(resumed?.volumeName ?? "");
	const [outputPath, setOutputPath] = useState(resumed?.outputPath ?? "");
	const [background, setBackground] = useState<PickedImage | null>(resumed?.background ?? null);
	const [volumeIcon, setVolumeIcon] = useState<PickedImage | null>(resumed?.volumeIcon ?? null);
	const [progress, setProgress] = useState<DmgProgress | null>(null);
	const [result, setResult] = useState<DmgResult | null>(resumed?.result ?? null);
	/** Something picked that could not be used. Build failures live on `result`. */
	const [error, setError] = useState<string | null>(null);
	const [building, setBuilding] = useState(isBuilding);
	const { target, newName, setNewName, askForName, badName, nameTaken } = useDmgName(
		outputPath,
		building || result?.success === true,
	);
	/** Changes with the app or a build, so an answer meant for the one before is dropped. */
	const turn = useRef(0);

	useEffect(() => globalThis.lazify.onDmgProgress(setProgress), []);

	const showOutcome = useCallback((outcome: DmgResult) => {
		setResult(outcome);
		setBuilding(false);
		setProgress(null);
	}, []);

	useEffect(() => {
		let mounted = true;

		if (isBuilding()) {
			void lastRun?.finished.then((outcome) => {
				if (mounted) showOutcome(outcome);
			});
		}

		return () => {
			mounted = false;
			if (lastRun?.result) lastRun = null;
		};
	}, [showOutcome]);

	/** Reads a bundle and fills the form from it. Shared by the picker and drops. */
	const loadApp = useCallback(
		async (appPath: string) => {
			if (isBuilding()) return;

			const load = ++turn.current;

			setError(null);
			setResult(null);
			setProgress(null);

			try {
				const info = await globalThis.lazify.inspectAppBundle(appPath);
				const defaultPath = await globalThis.lazify.defaultDmgPath(info.appPath, info.suggestedFileName);
				if (load !== turn.current) return;

				turn.current += 1;
				setApp(info);
				// Both prefilled from the bundle, so a build needs nothing but the button.
				setVolumeName(info.name);
				setOutputPath(defaultPath);
				setNewName(null);
			} catch (cause) {
				if (load === turn.current) setError(errorMessage(cause));
			}
		},
		[setNewName],
	);

	const chooseApp = useCallback(async () => {
		try {
			const picked = await globalThis.lazify.selectAppBundle();
			if (picked) await loadApp(picked);
		} catch (cause) {
			setError(errorMessage(cause));
		}
	}, [loadApp]);

	/**
	 * Takes the first thing dropped on the window, while no build is running.
	 *
	 * Only the first: dropping a folder of builds is a reasonable thing to try,
	 * and quietly packaging one of them would be worse than packaging the one the
	 * user let go of first. `inspectAppBundle` rejects whatever is not a bundle.
	 */
	useEffect(() => (building ? undefined : onAppDropped((appPath) => void loadApp(appPath))), [building, loadApp]);

	const chooseDestination = useCallback(async () => {
		if (!app) return;

		const asked = turn.current;

		try {
			const picked = await globalThis.lazify.selectDmgDestination(
				(!badName && target) || outputPath || app.suggestedFileName,
			);
			if (!picked || asked !== turn.current) return;

			setResult(null);
			setError(null);
			setOutputPath(picked);
			setNewName(null);
		} catch (cause) {
			setError(errorMessage(cause));
		}
	}, [app, badName, outputPath, setNewName, target]);

	/**
	 * Picks a backdrop or a volume icon and reads a thumbnail for it.
	 *
	 * The backdrop is previewed wider than the icon because it is shown as the
	 * window it will become, not as a chip.
	 */
	const chooseImage = useCallback(async (kind: "background" | "icon") => {
		const setImage = kind === "background" ? setBackground : setVolumeIcon;

		try {
			const picked = await globalThis.lazify.selectDmgImage(kind);
			if (!picked || isBuilding()) return;

			const image: PickedImage = { path: picked };

			setResult(null);
			setError(null);
			setImage(image);

			const previewUrl = await globalThis.lazify
				.dmgImagePreview(picked, kind === "background" ? 640 : 128)
				.catch(() => null);

			setImage((current) => (current === image ? { path: picked, previewUrl } : current));
		} catch (cause) {
			setError(errorMessage(cause));
		}
	}, []);

	const clearImage = useCallback((kind: "background" | "icon") => {
		setResult(null);

		if (kind === "background") setBackground(null);
		else setVolumeIcon(null);
	}, []);

	const build = useCallback(async () => {
		if (!app || !target || badName || isBuilding()) return;

		turn.current += 1;
		setBuilding(true);
		setResult(null);
		setError(null);
		setProgress(null);

		const exists = await globalThis.lazify.dmgExists(target).catch(() => false);
		if (isBuilding()) return;
		if (exists) {
			askForName(target);
			setBuilding(false);
			return;
		}

		lastRun = startRun({ app, volumeName, outputPath: target, background, volumeIcon });
		showOutcome(await lastRun.finished);
	}, [app, askForName, background, badName, showOutcome, target, volumeIcon, volumeName]);

	return {
		app,
		volumeName,
		setVolumeName: useCallback((name: string) => {
			setResult(null);
			setVolumeName(name);
		}, []),
		outputPath: badName ? outputPath : target,
		newName,
		setNewName: useCallback(
			(name: string) => {
				setResult(null);
				setNewName(name);
			},
			[setNewName],
		),
		badName,
		nameTaken,
		background,
		volumeIcon,
		progress,
		result,
		error,
		building,
		chooseApp,
		chooseDestination,
		chooseImage,
		clearImage,
		build,
		reset: useCallback(() => {
			turn.current += 1;
			setApp(null);
			setVolumeName("");
			setOutputPath("");
			setNewName(null);
			setBackground(null);
			setVolumeIcon(null);
			setResult(null);
			setError(null);
			setProgress(null);
		}, [setNewName]),
	};
}
