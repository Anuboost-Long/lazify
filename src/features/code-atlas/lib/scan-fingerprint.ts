export interface FingerprintEntry {
	path: string;
	size: number;
	modifiedMs: number;
}

/** FNV-1a: a short, stable digest of text. Not for secrecy; it only tells two file listings apart. */
export function digest(text: string) {
	let hash = 0x811c9dc5;
	for (let at = 0; at < text.length; at++) {
		hash ^= text.charCodeAt(at);
		hash = Math.imul(hash, 0x01000193) >>> 0;
	}
	return hash.toString(16).padStart(8, "0");
}

/**
 * What a scan was made from: the path, size and modification time of every file it reads,
 * plus the analyzer's version. Equal fingerprints mean the files are as they were, so the
 * saved scan is still right and nothing needs to be read again.
 */
export function fingerprintOf(entries: FingerprintEntry[], analysisVersion: number) {
	const lines = entries.map((entry) => `${entry.path}\t${entry.size}\t${Math.round(entry.modifiedMs)}`).sort();
	return `${analysisVersion}:${entries.length}:${digest(lines.join("\n"))}`;
}

export interface ChangeRules {
	/** Folders never scanned, wherever they sit. */
	skipped: ReadonlySet<string>;
	extensions: ReadonlySet<string>;
	isManifest: (name: string) => boolean;
	isEnvFile: (name: string) => boolean;
}

/** Whether a changed path is one the scan reads: a source, manifest or env file outside the skipped folders. */
export function isRelevantChange(relativePath: string, rules: ChangeRules) {
	const parts = relativePath.split("/").filter(Boolean);
	const name = parts.at(-1) ?? "";
	if (parts.slice(0, -1).some((part) => rules.skipped.has(part))) return false;
	const dot = name.lastIndexOf(".");
	const extension = dot > 0 ? name.slice(dot).toLowerCase() : "";
	return rules.extensions.has(extension) || rules.isManifest(name) || rules.isEnvFile(name);
}
