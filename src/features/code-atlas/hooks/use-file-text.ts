import { useEffect, useState } from "react";

import { readSmallText } from "@/platform/folders";

const MAX_FILE_BYTES = 400 * 1024;
/** Environment files are mapped by name only; their contents are never read, here or anywhere in Code Atlas. */
const ENV_FILE = /(^|\/)\.env(\.|$)/;

export type FileText =
	| { status: "unavailable" }
	| { status: "blocked" }
	| { status: "loading" }
	| { status: "failed" }
	| { status: "ready"; text: string };

const readTexts = new Map<string, string>();

/**
 * A scanned file's text, read when the file is opened as a blueprint. Nothing is read
 * for the sample city (it has no folder) or for an environment file, a read that
 * finishes after another file was opened is dropped, and a file is read once per visit.
 */
export function useFileText(projectRoot: string | undefined, filePath: string | null): FileText {
	const key = projectRoot && filePath ? `${projectRoot}/${filePath}` : null;
	const [loaded, setLoaded] = useState<{ key: string; result: "failed" | string } | null>(null);

	useEffect(() => {
		if (!key || !filePath || ENV_FILE.test(filePath) || readTexts.has(key)) return;
		let current = true;
		readSmallText(key, MAX_FILE_BYTES)
			.then((text) => {
				readTexts.set(key, text);
				if (current) setLoaded({ key, result: text });
			})
			.catch(() => {
				if (current) setLoaded({ key, result: "failed" });
			});
		return () => {
			current = false;
		};
	}, [key, filePath]);

	if (!key || !filePath) return { status: "unavailable" };
	if (ENV_FILE.test(filePath)) return { status: "blocked" };
	const cached = readTexts.get(key);
	if (cached !== undefined) return { status: "ready", text: cached };
	if (loaded?.key === key)
		return loaded.result === "failed" ? { status: "failed" } : { status: "ready", text: loaded.result };
	return { status: "loading" };
}
