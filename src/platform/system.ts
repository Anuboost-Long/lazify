import { desktop } from "@chain/sdk";

import path from "@/shared/lib/path";
import { uniqueId } from "@/shared/lib/unique-id";

import { execFile } from "./exec";
import { appTempPath, createFolder, writeFileBytes } from "./folders";

const OPENABLE_URL = /^(https?:|mailto:)/i;

export async function openExternalUrl(url: string): Promise<void> {
	if (!OPENABLE_URL.test(url)) throw new Error(`Only web and mail links can be opened: ${url}`);
	await execFile("open", [url]);
}

export async function revealInFileManager(targetPath: string): Promise<void> {
	await execFile("open", ["-R", targetPath]);
}

export async function openTerminal(targetPath: string): Promise<void> {
	await execFile("open", ["-a", "Terminal", targetPath]);
}

/**
 * Electron restarts so a freshly installed nvm reaches its main process's PATH.
 * Here every tool runs through a new login shell already, and the scans' caches
 * live in the page, so a reload is the whole restart. Terminals survive it.
 */
export async function relaunchApp(): Promise<void> {
	globalThis.location.reload();
}

/** Saves a copied image as a PNG so a terminal can be handed its path, or null when the clipboard holds no image. */
export async function saveClipboardImage(): Promise<string | null> {
	const png = await desktop.clipboard.readImage();
	if (!png) return null;

	const folder = path.join(await appTempPath(), uniqueId("lazify-paste"));
	const filePath = path.join(folder, "screenshot.png");

	await createFolder(folder);
	await writeFileBytes(filePath, png);

	return filePath;
}

export function readClipboardText(): Promise<string | null> {
	return desktop.clipboard.readText();
}
