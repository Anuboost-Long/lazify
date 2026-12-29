import { pathExistsOnDisk } from "@/platform/exec";
import { appTempPath, createFolder, deletePath, fileStat, pathExists, writeTextFile } from "@/platform/folders";
import { cutText } from "@/shared/lib/cut-text";
import path from "@/shared/lib/path";

import { bundleProblem, directorySize, findBundleIcon, readInfoPlist } from "./bundle";
import { imagePixelSize, writeIcns, writePng } from "./images";
import { inspectAppBundle } from "./inspect";
import { run } from "./run";
import type { CompileDmgOptions, DmgProgress, DmgResult } from "./types";
import { detachVolume, mountPointFrom, setCustomIconFlag } from "./volume";
import { layoutScript, windowLayout } from "./window-layout";

/**
 * HFS+ volume names are capped at 27 characters, and `hdiutil` fails outright
 * rather than truncating one that is too long.
 */
const MAX_VOLUME_NAME = 27;

/** Free space left in the mounted image for the icon and `.DS_Store`. */
const IMAGE_HEADROOM_MB = 32;

/** How long Finder gets to apply the layout, including a first-run TCC prompt. */
const LAYOUT_TIMEOUT_MS = 120_000;

/** Why the build cannot start, or null when it can. */
async function refusal(appPath: string, outputPath: string): Promise<string | null> {
	const problem = await bundleProblem(appPath);

	if (problem) return problem;

	if (!outputPath.toLowerCase().endsWith(".dmg")) {
		return "The output file needs a .dmg extension.";
	}

	// The folder beside the app was never picked, so only a command can see it.
	if (!(await pathExistsOnDisk(path.dirname(outputPath)))) {
		return "That destination folder no longer exists.";
	}

	// Refuse to write the image inside the bundle being packaged: `ditto` would
	// then be copying a directory that is growing as it reads it.
	if (path.resolve(outputPath).startsWith(`${path.resolve(appPath)}${path.sep}`)) {
		return "Choose a destination outside the app itself.";
	}

	if (await pathExistsOnDisk(outputPath)) {
		return `A file named ${path.basename(outputPath)} is already there. Choose a different name.`;
	}

	return null;
}

/**
 * What a thrown failure says, however it was thrown.
 *
 * Almost everything that can fail here already goes through `step()`, which
 * throws a plain `Error`. What is left is a native rejection that crossed the
 * bridge as something else — still worth showing, never "[object Object]".
 */
function messageOf(error: unknown): string {
	if (error instanceof Error) return error.message;
	if (typeof error === "string") return error;

	if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
		return error.message;
	}

	try {
		return JSON.stringify(error);
	} catch {
		return String(error);
	}
}

/** Runs a step the build cannot go on without; its own words carry the failure. */
async function step(command: string, args: string[], fallback: string, timeoutMs?: number) {
	const result = await run(command, args, timeoutMs);

	if (result.code !== 0) throw new Error(result.stderr.trim() || fallback);

	return result;
}

/**
 * The backdrop, staged rather than written after mounting, because Finder has to
 * be able to point at it in the same breath as it sets the layout. Dot-prefixed
 * so the window shows two icons and nothing else.
 */
async function stageBackground(stage: string, imagePath: string | null | undefined) {
	const nothing = { fileName: null, size: null, warning: null };

	if (!imagePath) return nothing;
	if (!(await pathExists(imagePath))) {
		return { ...nothing, warning: "That background image is no longer there, so the window was left plain." };
	}

	const backgroundDir = path.join(stage, ".background");
	const background = path.join(backgroundDir, "background.png");

	await createFolder(backgroundDir);

	if (!(await writePng(imagePath, background))) {
		return {
			...nothing,
			warning: "That background image could not be read, so the window was left plain.",
		};
	}

	return { fileName: "background.png", size: await imagePixelSize(background), warning: null };
}

/**
 * After the layout, never before: Finder deletes `.VolumeIcon.icns` and clears
 * the custom-icon flag as it writes the window out.
 */
async function applyVolumeIcon(
	appPath: string,
	mountPoint: string,
	chosen: string | null | undefined,
): Promise<string | null> {
	const chosenExists = Boolean(chosen) && (await pathExists(chosen as string));
	const source = chosenExists ? chosen : await findBundleIcon(appPath, await readInfoPlist(appPath));

	if (source && (await writeIcns(source, path.join(mountPoint, ".VolumeIcon.icns")))) {
		await setCustomIconFlag(mountPoint);
	}

	return chosen && !chosenExists ? "That disk icon is no longer there, so the app’s own icon was used." : null;
}

/** The size of a finished image, in a folder Lazify may not have been given to read. */
async function imageSize(outputPath: string): Promise<number> {
	try {
		return (await fileStat(outputPath)).size;
	} catch {
		const { stdout } = await run("stat", ["-f", "%z", outputPath]).catch(() => ({ stdout: "" }));
		return Number.parseInt(stdout, 10) || 0;
	}
}

/**
 * Builds the image. Resolves with a result either way rather than throwing, so
 * a failed build is something the page can show instead of an unhandled reject.
 *
 * The stage order is load-bearing — see the note in `./index.ts`.
 */
export async function compileDmg(
	options: CompileDmgOptions,
	onProgress?: (progress: DmgProgress) => void,
): Promise<DmgResult> {
	const { appPath, outputPath } = options;
	const failed = (message: string): DmgResult => ({
		success: false,
		outputPath: "",
		sizeBytes: 0,
		message,
		warning: null,
	});

	const refused = await refusal(appPath, outputPath);

	if (refused) return failed(refused);

	const info = await inspectAppBundle(appPath);
	const volumeName = cutText(options.volumeName?.trim() || info.name, MAX_VOLUME_NAME);

	// Staged in a temp directory rather than beside the app: the image gets
	// exactly what is put here, and the user's folder gets nothing it did not ask
	// for even if this fails halfway. The read/write image lives beside the stage
	// rather than in it, or `hdiutil` would be packaging its own output.
	const work = path.join(await appTempPath(), `lazify-dmg-${crypto.randomUUID()}`);
	const stage = path.join(work, "stage");
	const scratchImage = path.join(work, "scratch.dmg");
	/** Mounted right now, so the failure paths know to unmount before giving up. */
	let mountPoint: string | null = null;
	let warning: string | null = null;

	try {
		await createFolder(stage);

		onProgress?.({ step: "staging", detail: path.basename(appPath) });

		const appFileName = path.basename(appPath);

		await step("ditto", [appPath, path.join(stage, appFileName)], "Copying the app into the image failed.");

		// The drag-to-install half of the window.
		await step("ln", ["-s", "/Applications", path.join(stage, "Applications")], "Linking Applications failed.");

		const backdrop = await stageBackground(stage, options.backgroundImagePath);

		warning = backdrop.warning;

		const layout = windowLayout(backdrop.size);

		onProgress?.({ step: "styling", detail: volumeName });

		// Read/write, and deliberately roomier than the contents: the `.DS_Store`
		// and the volume icon are both written after this is mounted, and an image
		// sized exactly to its contents has nowhere to put them.
		await step(
			"hdiutil",
			[
				"create",
				"-volname",
				volumeName,
				"-srcfolder",
				stage,
				// HFS+ rather than APFS: an APFS image will not mount on macOS 10.12 and
				// earlier, and nothing here needs anything APFS offers.
				"-fs",
				"HFS+",
				"-size",
				`${Math.ceil((await directorySize(stage)) / (1024 * 1024)) + IMAGE_HEADROOM_MB}m`,
				// UDRW so it can be dressed. The image that ships is converted at the end.
				"-format",
				"UDRW",
				"-ov",
				scratchImage,
			],
			"Building the disk image failed.",
		);

		// `-nobrowse` and `-noautoopen` keep the half-built image from flashing up
		// in the user's Finder while this works on it.
		const attach = await step(
			"hdiutil",
			["attach", scratchImage, "-nobrowse", "-noverify", "-noautoopen"],
			"The disk image could not be mounted to style it.",
		);

		mountPoint = mountPointFrom(attach.stdout);

		if (!mountPoint) {
			return failed("The disk image mounted somewhere this could not find.");
		}

		// Not `volumeName`: mounting a second volume of the same name gets you
		// "Name 1", and Finder only answers to what the volume is actually called.
		const diskName = path.basename(mountPoint);
		const script = path.join(work, "layout.applescript");

		await writeTextFile(script, layoutScript(diskName, appFileName, layout, backdrop.fileName));

		const styled = await run("osascript", [script], LAYOUT_TIMEOUT_MS);

		if (styled.code !== 0) {
			// Everything past here still works, and a plain window on a working image
			// beats no image at all — so this is carried out as a warning.
			warning = [
				warning,
				"The window layout could not be applied, so the image opens as a plain folder. " +
					"Allow Lazify to control Finder in System Settings › Privacy & Security › " +
					"Automation, then build again.",
			]
				.filter(Boolean)
				.join(" ");
		}

		const iconWarning = await applyVolumeIcon(appPath, mountPoint, options.volumeIconPath);
		warning = [warning, iconWarning].filter(Boolean).join(" ") || null;

		await detachVolume(mountPoint);
		mountPoint = null;

		onProgress?.({ step: "compressing", detail: path.basename(outputPath) });

		// UDZO is the compressed read-only format a distributable DMG uses. The
		// headroom left above compresses away to nothing here.
		await step(
			"hdiutil",
			[
				"convert",
				scratchImage,
				"-format",
				"UDZO",
				"-o",
				// No `-ov`: a file that appeared here during the build is kept, and the build fails.
				outputPath,
			],
			"Compressing the disk image failed.",
		);

		onProgress?.({ step: "done", detail: path.basename(outputPath) });

		return {
			success: true,
			outputPath,
			sizeBytes: await imageSize(outputPath),
			message: null,
			warning,
		};
	} catch (error) {
		return failed(messageOf(error));
	} finally {
		// A volume left mounted by a build that threw is the one piece of mess here
		// the user would have to clear up by hand.
		if (mountPoint) await detachVolume(mountPoint);

		// The staged copy is a full duplicate of the app, and the scratch image is
		// another. Leaving them behind would fill the temp directory two copies at
		// a time.
		await deletePath(work).catch(() => undefined);
	}
}
