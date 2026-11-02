import {
	appDataPath,
	createFolder,
	deletePath,
	listFolder,
	readTextFile,
	writeTextFile,
	type FolderEntry,
} from "@/platform/folders";

import { ANALYSIS_VERSION } from "./detect-projects";
import type { ProjectScan } from "./project-graph";
import { digest } from "./scan-fingerprint";

const FORMAT_VERSION = 1;
const KEEP_NEWEST = 30;
const KEEP_DAYS = 90;

export interface Snapshot {
	format: number;
	analysis: number;
	root: string;
	savedAt: number;
	fingerprint: string;
	scan: ProjectScan;
}

const loading = new Map<string, Promise<Snapshot | null>>();

async function snapshotFile(root: string) {
	const name = root.slice(root.lastIndexOf("/") + 1).replaceAll(/[^\w.-]/g, "_");
	return { folder: `${await appDataPath()}/code-atlas`, file: `${name}-${digest(root)}.json` };
}

async function readSnapshot(root: string): Promise<Snapshot | null> {
	try {
		const { folder, file } = await snapshotFile(root);
		const text = await readTextFile(`${folder}/${file}`);
		const parsed = text ? (JSON.parse(text) as Snapshot) : null;
		const usable = parsed?.format === FORMAT_VERSION && parsed.analysis === ANALYSIS_VERSION && parsed.root === root;
		return usable ? parsed : null;
	} catch {
		return null;
	}
}

/** The last scan saved for a project, if it was made by this version of the analyzer. Read once per run. */
export function loadSnapshot(root: string) {
	const known = loading.get(root);
	if (known) return known;
	const started = readSnapshot(root);
	loading.set(root, started);
	return started;
}

/** Saved scans to delete: any older than 90 days, then any beyond the 30 most recently written. The file just saved is never one. */
export function snapshotsToDelete(
	entries: Pick<FolderEntry, "path" | "name" | "kind" | "modifiedMs">[],
	now: number,
	keep: string,
) {
	const oldest = now - KEEP_DAYS * 24 * 60 * 60 * 1000;
	const saved = entries
		.filter((entry) => entry.kind === "file" && entry.name.endsWith(".json") && entry.name !== keep)
		.sort((a, b) => b.modifiedMs - a.modifiedMs);
	return saved
		.filter((entry, index) => entry.modifiedMs < oldest || index >= KEEP_NEWEST - 1)
		.map((entry) => entry.path);
}

async function pruneSnapshots(folder: string, keep: string) {
	try {
		const entries = await listFolder(folder);
		for (const path of snapshotsToDelete(entries, Date.now(), keep)) await deletePath(path);
	} catch {
		// Old scans left behind cost disk space only.
	}
}

/** Saves a scan next to the app's own data, never in the project. A failure only means the next open scans again. */
export async function saveSnapshot(root: string, fingerprint: string, scan: ProjectScan) {
	const snapshot: Snapshot = {
		format: FORMAT_VERSION,
		analysis: ANALYSIS_VERSION,
		root,
		savedAt: Date.now(),
		fingerprint,
		scan,
	};
	loading.set(root, Promise.resolve(snapshot));
	try {
		const { folder, file } = await snapshotFile(root);
		await createFolder(folder);
		await writeTextFile(`${folder}/${file}`, JSON.stringify(snapshot));
		await pruneSnapshots(folder, file);
	} catch {
		// Keeping the in-memory copy is enough for this run.
	}
}
