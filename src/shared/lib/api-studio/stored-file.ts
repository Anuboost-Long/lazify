import { readFileBytes, movePath, readTextFile } from "@/platform/folders";
import { logError } from "@/shared/lib/diagnostics/logger";
import { inTurn } from "@/shared/lib/in-turn";

/** The file couldn't be understood. It now sits at `copyPath`, so reading again starts empty. */
export class DamagedFileError extends Error {
	constructor(
		readonly filePath: string,
		readonly copyPath: string,
	) {
		super(`${filePath} is damaged. It was kept as ${copyPath}.`);
		this.name = "DamagedFileError";
	}
}

/** Null when there is no such file; undefined when its bytes aren't text. */
async function textOf(filePath: string): Promise<string | null | undefined> {
	try {
		return await readTextFile(filePath);
	} catch (error) {
		if ((error as { code?: string } | null)?.code !== "INVALID_ARGUMENT") throw error;

		await readFileBytes(filePath);
		return undefined;
	}
}

function parsed(content: string | undefined): unknown {
	if (content === undefined) return undefined;

	try {
		return JSON.parse(content);
	} catch {
		return undefined;
	}
}

/**
 * A JSON object kept on disk, or null when nothing was kept. A file that can't
 * be read throws, and a damaged one is moved aside first: answering "empty"
 * for either would let the next save replace everything in it.
 */
export async function readStored<T extends object>(filePath: string, version?: number): Promise<Partial<T> | null> {
	const content = await textOf(filePath);
	if (content === null || content === "") return null;

	const stored = parsed(content);
	const usable = typeof stored === "object" && stored !== null && !Array.isArray(stored);

	if (usable && (version === undefined || (stored as { version?: unknown }).version === version)) {
		return stored as Partial<T>;
	}

	const copyPath = `${filePath.replace(/\.json$/, "")}.damaged-${Date.now()}.json`;
	await movePath(filePath, copyPath);

	const error = new DamagedFileError(filePath, copyPath);
	void logError("api-studio", error.message);
	throw error;
}

/** Runs again once a damaged file has been moved aside. */
export async function pastDamage<T>(work: () => Promise<T>, onDamage?: (error: DamagedFileError) => void): Promise<T> {
	for (;;) {
		try {
			return await work();
		} catch (error) {
			if (!(error instanceof DamagedFileError)) throw error;
			onDamage?.(error);
		}
	}
}

/** One store's reads and changes, one at a time. A change goes on past damage, and the next read reports it. */
export function storeTurns() {
	const turn = inTurn();
	let unreported: DamagedFileError | null = null;

	return {
		read: <T>(work: () => Promise<T>) =>
			turn(() => {
				const damage = unreported;
				unreported = null;
				if (damage) throw damage;

				return work();
			}),
		change: <T>(work: () => Promise<T>) =>
			turn(() =>
				pastDamage(work, (error) => {
					unreported = error;
				}),
			),
	};
}
